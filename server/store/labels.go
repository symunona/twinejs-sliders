package store

import (
	"encoding/json"
	"os"
	"strings"
)

// storyLabels is what a library sorts and filters by without holding the story.
type storyLabels struct {
	tags  []string
	group *string
}

// labelsOf reads the two fields off a story body. Never nil: a body without them has none.
func labelsOf(rawTags, rawGroup json.RawMessage) storyLabels {
	var tags []string
	var group string

	_ = json.Unmarshal(rawTags, &tags)
	_ = json.Unmarshal(rawGroup, &group)
	if tags == nil {
		tags = []string{}
	}
	group = strings.TrimSpace(group)
	return storyLabels{tags: tags, group: &group}
}

type cachedLabels struct {
	hash string
	storyLabels
}

// labels is meta.json's tags and group, or for a story not written since the fields exist,
// the ones in its body.
//
// Nothing is written back: no migration, and a List never moves a file under a writer. The
// answer is kept in memory instead, by body hash, so a poll does not re-read every old
// story. The story's next write stores them for good.
func (s *Store) labels(m Meta) storyLabels {
	known := storyLabels{tags: m.Tags, group: m.Group}

	if m.Deleted || (m.Tags != nil && m.Group != nil) {
		return known
	}
	if hit, ok := s.bodyLabels.Load(m.ID); ok {
		if c := hit.(cachedLabels); c.hash == m.Hash {
			return c.storyLabels
		}
	}

	var fields struct {
		Tags  json.RawMessage `json:"tags"`
		Group json.RawMessage `json:"group"`
	}
	body, err := os.ReadFile(s.storyPath(m.ID))
	if err != nil || json.Unmarshal(body, &fields) != nil {
		return known
	}

	found := labelsOf(fields.Tags, fields.Group)
	s.bodyLabels.Store(m.ID, cachedLabels{hash: m.Hash, storyLabels: found})
	return found
}
