/**
 * The `[scene]` reference, one keypress from the passage editor.
 *
 * Every key list here is IMPORTED from the parser rather than retyped, so a key added to
 * `TOP_LEVEL_KEYS` (or `ENTITY_KEYS`, or …) fails the build until it is documented. Help
 * that drifts from the parser is worse than no help — an author trusts it and then hunts a
 * squiggle that is telling the truth.
 *
 * The prose stays English rather than going through i18n: it documents literal YAML keys
 * and worked examples in a format whose keywords are English. Only the chrome — the title
 * and the toolbar button — is translated.
 */

import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {Tab, TabList, TabPanel, Tabs} from 'react-tabs';
import {
	BEAT_BODY_KEYS,
	BEAT_COMMAND_KEYS,
	BOX_KEYS,
	CAMERA_KEYS,
	ENTITY_KEYS,
	LINK_KEYS,
	LOOP_KEYS,
	MUSIC_KEYS,
	SAY_KEYS,
	TOP_LEVEL_KEYS
} from '@sliders/scene-schema';
import {
	BG_MOTIONS,
	BUBBLE_KEYS,
	BUBBLE_LEAVES,
	BUBBLE_ANCHORS,
	BUBBLE_TAILS,
	BUBBLE_ALIGNS,
	BUBBLE_ENTERS,
	BUBBLE_VALIGNS,
	BUBBLE_PLACES,
	BUBBLE_PRESETS,
	BUBBLE_SHAPES,
	BUBBLE_SIZINGS,
	EASE_KINDS,
	EASE_NAMES,
	ENTITY_FITS,
	FIT_Z,
	EMIT_KEYS,
	TEXT_KEYS,
	VIDEO_KEYS,
	GRADE_KEYS,
	GROUP_MEMBER_KEYS,
	MUSIC_DEFAULT_FADE,
	MUSIC_MAIN_TRACK,
	POSE_LOOPS,
	LAYERS,
	SCENE_LOCKS,
	SCENE_TRANSITION_KINDS
} from '@sliders/scene-types';
import {DEFAULT_DURATIONS} from '@sliders/scene-core';
import {DialogCard} from '../../components/container/dialog-card';
import {DialogComponentProps} from '../dialogs.types';
import {FX_IDS} from '../passage-edit/use-scene-hints';
import './scene-help.css';

/** One row of a key table. */
type KeyHelp<T extends readonly string[]> = Record<T[number], string>;

const TOP_LEVEL_HELP: KeyHelp<typeof TOP_LEVEL_KEYS> = {
	autoAdvance:
		'Seconds a beat holds the screen when it has no dur: of its own. 0 waits for a click. Overrides the reader\u2019s own setting, and is overridden by a beat\u2019s dur:. Not inherited through from:.',
	ease:
		'The curve every beat in this scene moves on, unless the beat says otherwise. Same shapes a beat\u2019s ease: takes \u2014 one name, or a map keyed by what is moving. There is no reader preference under this one: pacing is theirs to argue with, the shape of a movement is yours.',
	beats: 'The timeline. A list, played in order.',
	bubble:
		'How every line in this scene is painted, unless it says otherwise. Takes the same keys a beat\u2019s bubble: takes. Four layers, widest first: the story\u2019s sliders.bubble.* variables, this, the speaking character\u2019s own bubble:, then the beat. Merged key by key, so a scene naming only a font: leaves a character\u2019s as: whisper alone.',
	bg: `Backdrop, by asset name. Not a layer, never a file path. bg: ~ means none. The long form gives it motion: bg: {id: cellar, fx: parallax_left, speed: 20} — fx: is one of ${BG_MOTIONS.join(
		', '
	)} or a token your stylesheet paints, speed: is the seconds one cycle takes (each motion has its own default). A beat may carry the same key to cut to another backdrop.`,
	camera: `{at: [x, y], zoom: 1}. Origin is screen centre, +y is up.`,
	cast: 'Characters on stage, as id: {…} entries.',
	entities:
		'Anything on stage, as id: {…} entries, without saying whether it is a character or an asset. cast: and props: are the same thing with the kind spelled out.',
	from: 'Inherit another scene state, by its passage name, and become a patch over it.',
	fx: 'Screen effects, as a list.',
	links: 'Ways out of the scene. In a scene passage these are the ONLY ways out.',
	linkList:
		'Draws those ways out INSIDE the stage box instead of in a list under it. Writing the key at all is the switch — every key in it is optional. at: [x, y] is the list’s centre and w:/h: its size, all fractions of the stage box measured from its top left, the way a bubble’s at: is and not the way an entity’s is. as: is a token your stylesheet paints. show: auto | always | never overrules the story-wide sliders.showLinks, and auto is the standing rule: the list stays hidden while the beats already offer the reader something to click. icon: and transition: are defaults each entry may override.',
	music: `What plays, by sound name. music: rain loops it (volume 1), music: rain@0.4 turns it down, music: ~ stops everything. A map of names is parallel tracks: music: {mellow: {id: strings, loop: true}, drums: drum-loop@0.3} — those do NOT loop unless told to. Not inherited from the passage before: say it in every scene that wants it, and the same track under the same name plays straight through a passage change without restarting. Keys under Stage ▸ Music.`,
	locked: `What the visual editor must not let a gesture change here: true for the whole stage, or a list — ${SCENE_LOCKS.join(
		', '
	)}. An editor hint only; the player ignores it. Use it on a shot that is already framed, where grabbing empty ground would pan it by accident.`,
	props: 'Objects on stage. Same entry shape as cast:.',
	transition: `How THIS scene arrives: transition: push-left 0.6s in_out, or {kind: push-left, dur: 0.6, ease: in_out}. Kinds: ${SCENE_TRANSITION_KINDS.join(
		', '
	)}. Order, first wins: the clicked link\u2019s transition:, the leaving scene\u2019s linkList: transition:, this, the story\u2019s config.body.transition.name / .duration / .ease. Not inherited through from: \u2014 a from: scene with none of the first three cuts, its stage change is the transition. No cap. Stepping back plays it reversed.`
};

const ENTITY_HELP: KeyHelp<typeof ENTITY_KEYS> = {
	at: 'Position. A bare number is x, with the feet on the stage baseline; [x, y] is both.',
	fit: `Draw this entity as a full-bleed PLANE instead of a sprite: it fills the stage and its picture is fitted to it. ${ENTITY_FITS.join(
		' or '
	)} — cover fills and crops, contain fits the whole picture in. A plane sits in the same z space as the cast, so a transparent PNG at z: 1 is a wall to stand behind. at:, of:, scale: and rot: do nothing on one; z:, opacity: and flip: still do. Without a z: it sits at ${FIT_Z}, behind everyone.`,
	text: `Words on the stage, instead of an asset \u2014 sign: {at: [0, 0.3], text: {say: NO ENTRY, as: caption, w: 0.3, h: 0.1}}, or just text: NO ENTRY. They stay until a beat takes them away, and move and fade like any prop. w: and h: are the box as fractions of the stage; the type fits it. Same looks and marks as a bubble. Keys: ${TEXT_KEYS.join(
		', '
	)}. Merged per key over the beat before; text: ~ takes the words away.`,
	video: `A video linked from the web, instead of an asset \u2014 film: {at: [0, 0], scale: 0.5, video: {url: https://youtu.be/\u2026}}. Nothing is uploaded: url: is a YouTube link, a Google Drive file link or a direct .mp4/.webm, and it stops working when its owner removes or unshares it. No ref: needed. At scale: 1 it is as big as the stage. Keys: ${VIDEO_KEYS.join(
		', '
	)}; all but url are true/false. Defaults: autoplay true, controls/muted/loop false. play: true starts it, play: false pauses \u2014 so autoplay: false on the entry plus a later beat video: {play: true} plays it on that click. Merged per key over the beat before; video: ~ resets. A Google Drive video cannot be started for the reader: they press its own play button, and they need access to the file.`,
	emit: `Overrides a particle emitter\u2019s settings for this entity — emit: {rate: 80, color: '#ff8800', sprite: lamp-glow}. Only on a particle emitter (an fx asset made in the Particles dialog: a preset, not a picture). sprite: is ANY still image asset, by name. Keys: ${EMIT_KEYS.join(
		', '
	)}. Distances are fractions of the emitter box, angle 0 is up. A beat\u2019s emit merges over the one before it, key by key; emit: {rate: 0} stops new particles, emit: ~ clears the overrides.`,
	flip: 'true mirrors the sprite horizontally.',
	grade: `A live colour grade on the art, without touching the file — grade: {warmth: 30, brightness: -15}. The asset editor\u2019s colour sliders by the same names and ranges: ${GRADE_KEYS.join(
		', '
	)}. And map: recolours by lightness, before the sliders — map: {0: '#000000', 0.7: '#1965DF', 1: '#FFFFFF'}; map: ~ takes it off. A beat\u2019s grade merges over the one before it, key by key; a key at rest (warmth: 0) resets that key, grade: ~ clears them all. Changes between beats fade over the beat\u2019s dur:.`,
	if: 'Only put this entity on stage when the condition holds — drone: {at: 0.2, if: passage.visits == 1}. Its beats go with it. In the player only: the editor preview shows everything. See the Links tab for what a condition can say.',
	highlight:
		'How a clickable entity lights up under the pointer. A CSS colour (gold, #ffcc00) tints the default glow; gold, danger, cold and warm are built in. Any other word reaches the DOM as data-highlight for your stylesheet to paint.',
	pulse:
		'true makes a clickable entity beat gently, so the reader sees it is a button, also on a phone. Only while it has a link:. It stands still under the pointer, where the glow takes over. A group beats as one. pulse: false on a beat stops it.',
	layer: `Legacy sugar for z:. ${LAYERS.join(', ')} — back is z: -1, front is z: 2, mid writes nothing. An explicit z: wins.`,
	link:
		'Makes this entity clickable: the reader clicks it and goes to that passage. A passage name, or the name of an entry under links: — which gives it that entry’s if: for free. link: {to: Cellar, if: has_key} spells it out. A link set on a beat holds for every beat after it; link: ~ takes it away.',
	of: `Hang this entity off another one: at: becomes an offset from it. of: ~ detaches.`,
	opacity: '0 to 1. 1 is the default.',
	pose:
		'Which named pose of the character to draw — idle, angry, walk, whatever it has. A pose the character animates (steps, or an animated file) plays by itself. A LIST animates in the scene: pose: [walk_1, walk_2], or pose: [{name: walk_1, dur: 0.1, at: -0.2}] to time and move each step. dur is seconds, 0.1 by default.',
	poseLoop: `How a pose: list ends. ${POSE_LOOPS.join(
		', '
	)} — all loops forever (the default), once plays through and holds the last step.`,
	ref: 'The asset or character this id draws, when the id is not the asset name itself.',
	rot: 'Tilt, in degrees clockwise, about the same origin scale: grows about — so a leaning character keeps its feet where they were. Negative leans the other way. Pin that origin in the asset or character editor.',
	scale: 'Uniform size multiplier, about the origin, so feet stay on the floor. \u2265 0; 0 = not drawn, so scale: 0 \u2192 1 is a zoom in.',
	stretch:
		'Squeeze: [x, y] multipliers on top of scale:, about the same origin — stretch: [1.4, 1] is wider, [1, 0.8] squatter. The edge handles on the stage write it; the selection row\u2019s reset button takes it away.',
	crop: 'Shows a part of the picture, the file stays whole: {x, y, w, h} in fractions of it, from the top left. crop: {x: 0.25, w: 0.5} is the middle half. at:, scale:, rot: and flip: then act on the visible part. crop: ~ shows all again.',
	group: `Several pictures drawn as one entity: group: {logo: {ref: kahoot-logo, at: [0, 0]}, hand: {ref: tap-hand, at: [0.1, -0.05]}}. at: is measured from the group, the last one is on top. Everything else on the entry and on beats — at:, scale:, rot:, opacity:, link:, z: — is about the whole group. A picture takes ${GROUP_MEMBER_KEYS.join(
		', '
	)}. No group inside a group.`,
	motion: `A motion the entity plays by itself — the backdrop\u2019s fx: presets on any sprite or plane: ${BG_MOTIONS.join(
		', '
	)}. motion: {id: scroll_infinite_left, speed: 12} sets the seconds per cycle. Several planes at different z: and speeds are a parallax stack. motion: ~ stops it.`,
	locked:
		'Editor only. true and the stage will not pick this entity up by pointer — a backdrop layer stays put while you stage the cast in front of it. Clicking its line still selects it.',
	z: 'Draw order for the whole stage. Higher is nearer. Otherwise depth comes from y.'
};

/**
 * One table for the single long form and for each keyed entry: they take the same keys,
 * bar `stop-other-tracks`, which belongs to the map holding the tracks.
 */
const MUSIC_HELP: KeyHelp<typeof MUSIC_KEYS> = {
	fade: `Seconds to fade in, fade out and ramp a volume change: fade: 2s, fade: 500ms, fade: 0 cuts. Default ${MUSIC_DEFAULT_FADE}s.`,
	id: `The sound, by name. Without id: an entry PATCHES the running track of that name — wind: {volume: 0.2} turns wind down, and does nothing if wind is not playing. The short form music: rain is the track called ${MUSIC_MAIN_TRACK}.`,
	loop: `true loops forever, false plays once and stops, a number is how many plays in all (loop: 3). {${LOOP_KEYS.join(
		', '
	)}} loops a section: play from the start, and on reaching to: (or the end) jump back to from: — loop: {from: 2s, to: 14s} plays the intro once. Default: true for music: rain, false for a keyed track.`,
	restart: 'true starts the track over even when it is already playing. Otherwise the same sound under the same track name keeps going.',
	start: 'Seconds into the file to begin at: start: 12s.',
	'stop-other-tracks':
		'all stops every track this music: does not name. A list (or one name) stops just those: stop-other-tracks: [drums, wind]. Sits beside the tracks, not inside one.',
	volume: '0 to 1. rain@0.4 is the short way.'
};

const MUSIC_SAMPLE = `music:                      # parallel tracks, by a name you choose
  mellow: {id: strings, loop: true, fade: 3s}
  drums: drum-loop@0.3
beats:
  - mira: "Listen."
  - music: {drums: ~}                    # stop one track
  - mira: {say: "Quiet now.", music: {mellow: {volume: 0.2}}}
  - music: {id: chase, stop-other-tracks: all}   # one track, the rest stop`;

const CAMERA_HELP: KeyHelp<typeof CAMERA_KEYS> = {
	at: 'Where the camera looks, in the same coordinates entities use.',
	zoom: '1 is the whole stage. Above 1 moves in.'
};

/**
 * One sentence, two tables: a beat body and a `box:` map both take `dur:` and mean the
 * same thing by it.
 */
const EASE_HELP =
	`How this beat\u2019s stage changes move, where dur: says how long. One name for everything it moves \u2014 ${EASE_NAMES.join(
		', '
	)}, or a CSS timing function written out \u2014 or a map keyed by WHAT is moving: ease: {move: back_out, scale: linear}. Those keys are ${EASE_KINDS.join(
		', '
	)}.`;

const DUR_HELP =
	'Seconds this beat holds the screen, and how long its stage changes take. Without it, a line waits for the reader and a stage-only beat plays straight on.';

const BG_BEAT_HELP =
	'Change the backdrop from this beat on, by asset name, or bg: ~ to take it away. Takes the same long form the scene\u2019s own bg: does, so a cut can add or drop a motion. It is stage state: every later beat keeps it, and the scrubber stepping back shows the old one.';

const MUSIC_BEAT_HELP =
	'Change the music from this beat on: same forms as the scene\u2019s music:. Tracks it does not name keep playing; music: ~ stops them all. State, like bg: \u2014 the scrubber stepping back plays what was playing there.';

const SFX_HELP =
	'Fire a sound once, as this beat arrives, by asset name. sfx: door@0.5 turns it down. For a sound that keeps playing, use the scene’s music: instead.';

const BEAT_HELP: KeyHelp<typeof BEAT_COMMAND_KEYS> = {
	bg: BG_BEAT_HELP,
	box: 'Narration, with nobody speaking.',
	fx: 'Fire an effect for this beat.',
	mark: 'Name this state so another scene can start from: it. Draws nothing.',
	music: MUSIC_BEAT_HELP,
	sfx: SFX_HELP,
	wait: 'Pause, in seconds. wait: click holds for the reader instead, and the words on screen stay.'
};

const SAY_HELP: KeyHelp<typeof SAY_KEYS> = {
	as: 'The bubble style, by name. Shorthand for bubble: {as: …}.',
	bubble: 'Bubble style and placement, as a map. See the keys below.',
	say: 'What this entity says. Everything else in the beat is a stage change.'
};

const BOX_HELP: KeyHelp<typeof BOX_KEYS> = {
	as: 'The style, by name. Same tokens a bubble uses.',
	bg: BG_BEAT_HELP,
	bubble: 'Style and placement, as a map.',
	dur: DUR_HELP,
	ease: EASE_HELP,
	if: 'Only play this box when the condition holds — box: {text: "…", if: has_key}. Same as if: beside box:.',
	music: MUSIC_BEAT_HELP,
	sfx: SFX_HELP,
	text: 'The narration itself. box: "…" is the short way of writing this.'
};

const BEAT_BODY_HELP: KeyHelp<typeof BEAT_BODY_KEYS> = {
	bg: BG_BEAT_HELP,
	dur: DUR_HELP,
	ease: EASE_HELP,
	music: MUSIC_BEAT_HELP,
	sfx: SFX_HELP,
	spin:
		'Full turns in place during this beat \u2014 portal: {scale: 1, spin: 1, dur: 1} zooms in while it turns once. 1 is clockwise, -1 the other way, 2 is two turns. Whole numbers only: it ends where it began. Default 1 second; dur: and ease: time it. For a tilt that stays, use rot:.'
};

const BUBBLE_HELP: KeyHelp<typeof BUBBLE_KEYS> = {
	align: `Where the words sit across the box: ${BUBBLE_ALIGNS.join(
		', '
	)}. Unset = left, or what the style says (narrator centres).`,
	accent:
		'The second colour: a drawn style\u2019s outline, offset slab or highlight. The CSS presets have one surface and ignore it.',
	anchor: `What the bubble hangs off: ${BUBBLE_ANCHORS.join(
		', '
	)}. scene detaches it \u2014 no tail, no following the speaker, at: alone says where it goes. Good for a caption or an off-screen voice.`,
	as: `Style token. DRAWN styles (SVG, they replace the box): ${BUBBLE_SHAPES.join(
		', '
	)}. CSS presets (a look over the normal box): ${BUBBLE_PRESETS.join(
		', '
	)}. Any other name is yours to paint in the story stylesheet.`,
	at:
		'[x, y] — the bubble\'s centre, as fractions of the stage box from its top left. Wins over place:. This is what dragging a bubble in the preview writes.',
	bg: 'Background colour. Any CSS colour.',
	enter: `How the bubble arrives: ${BUBBLE_ENTERS.join(
		', '
	)}. Default fade. Played once, when the bubble appears. appear = simply there, no fade, no slide. none = no fade, but it still slides into place. dissolve, fly-* (from that side) and grow run at constant speed, never slide, and play again when the speaker says something else: as slide decks do it.`,
	enterDur:
		'Seconds the enter animation takes. Default 0.2. 0, enter: none or enter: appear = no animation.',
	leave: `How the bubble goes: ${BUBBLE_LEAVES.join(
		', '
	)}. Default none: gone at once. Also when the same speaker says something else: the old bubble goes, a new one comes. Not for the narration box.`,
	leaveDur: 'Seconds the leave animation takes. Default 0.2.',
	under: 'A prop or character on the stage that is drawn over the bubble, with everything over it: a fade to black that also covers the words. Unset = the bubble is over the whole stage. Not for the narration box.',
	color: 'Text colour.',
	name:
		'The name on a comms or terminal plate. Unset = the character\u2019s own name. On any other style it is set over the words.',
	font: 'Font family, e.g. Georgia, serif.',
	place: `Where the bubble sits: ${BUBBLE_PLACES.join(
		', '
	)}. auto hangs it off the speaker.`,
	h: 'Height, as a fraction of the stage height. Only sizing: absolute and sizing: manual read it — an auto bubble is as tall as its words. Dragging a bubble’s top or bottom edge in the preview writes this.',
	tail: `What the tail points at: ${BUBBLE_TAILS.join(
		', '
	)}, or [x, y]. mouth (default for a character) follows the speaker. nearest aims at the closest edge of the speaker's box, or its centre when the bubble sits over it — for an object that talks. none grows no tail (default for an object). [x, y] is a free stage point, as fractions of the stage box: a door, a window, somebody off the side of the frame. anchor: scene ignores it, having no tail at all. Dragging the anchor cross in the preview writes [x, y]; the beat panel's Tail row sets the rest.`,
	size: 'Text size multiplier. 1 is the stage default.',
	sizing: `How the box is decided: ${BUBBLE_SIZINGS.join(
		', '
	)}. auto snaps to the words and w: only caps the width. absolute fixes the box to w: x h: of the STAGE and scales the text to fit it, so every panel is composed at the same size whatever it says. manual fixes the same box and leaves the text its normal size — what resizing a bubble by its top or bottom edge writes.`,
	valign: `Where the words sit down the box: ${BUBBLE_VALIGNS.join(
		', '
	)}. Only a box taller than its words has room to move them — sizing: absolute or manual. Unset = top.`,
	w: 'Width, as a fraction of the stage width. The wrap cap under sizing: auto, the exact width under sizing: absolute and sizing: manual. Resizing a bubble in the preview writes this.'
};

const LINK_HELP: KeyHelp<typeof LINK_KEYS> = {
	icon: 'Icon name shown on the choice.',
	if: 'Only offer this choice when the condition holds. See the warning below.',
	to: 'Target passage name. Optional when a beat already wrote [[name->Target]].',
	transition:
		'How the next passage arrives when this one is clicked: push-left 0.6s, fade-dark, cut. Beats the destination scene\u2019s own transition:. Same grammar as the scene key.'
};

/** A YAML sample. Monospaced, never wrapped, never editable. */
const Sample: React.FC<{children: string}> = ({children}) => (
	<pre className="scene-help-sample">
		<code>{children}</code>
	</pre>
);

const KeyTable: React.FC<{
	keys: readonly string[];
	help: Record<string, string>;
}> = ({help, keys}) => (
	<table className="scene-help-keys">
		<tbody>
			{keys.map(key => (
				<tr key={key}>
					<th scope="row">{key}</th>
					<td>{help[key]}</td>
				</tr>
			))}
		</tbody>
	</table>
);

const BUBBLE_SAMPLE = `beats:
  - mira: {say: "Get out.", as: bold-italic}
  - joren: {say: "MOVE!", as: yell}
  - narrator: {say: "The lamps go out.", as: narrator, bubble: {place: top, w: 0.6}}
  - mira: {say: "Over here.", bubble: {at: [0.7, 0.25], w: 0.3}}
  - box: {text: "Somewhere, a door.", as: whisper}`;

const CONVERSATION_SAMPLE = `[scene]
bg: tavern-night

cast:
  mira:  {at: -0.4, pose: idle}
  joren: {at: 0.35, pose: idle, flip: true}

props:
  candle: {at: [0.1, -0.2], z: 2}

beats:
  - mira: "You shouldn't have come back."
  - joren: "And yet."
  - mira: {pose: angry, at: -0.25, say: "Get out."}
  - wait: 0.5
  - box: "The candle gutters."
  - mark: tense
  - mira: "Will you [[stay->Tavern Fight]] or [[go->Street]]?"

links:
  stay: {to: Tavern Fight, icon: sword}
  go:   {to: Street, transition: fade}

[continued]`;

const PATCH_SAMPLE = `[scene]
from: Tavern Night@tense    # or Tavern Night, or Tavern Night@enter
cast:
  mira: {pose: angry}       # a delta, not a whole definition
  joren: ~                  # remove him from the stage
beats:
  - mira: "Then draw."

[continued]`;

export const SceneHelpDialog: React.FC<DialogComponentProps> = props => {
	const {t} = useTranslation();

	return (
		<DialogCard
			{...props}
			className="scene-help-dialog"
			headerLabel={t('dialogs.sceneHelp.title')}
			maximizable
		>
			<div className="scene-help">
				{/* Top of the window on purpose: it is the one thing that saves typing in
				    every single section below. */}
				<p className="scene-help-hotkey">
					<kbd>Ctrl</kbd> + <kbd>Space</kbd> — pick a name instead of typing it.
					Inside a <code>[scene]</code> block it offers what the cursor is
					standing in: backdrops after <code>bg:</code>, characters under{' '}
					<code>cast:</code>, assets under <code>props:</code>, a character&apos;s own
					poses after <code>pose:</code>, layers, effects, and passage names
					after <code>to:</code>. Inside <code>[[…]]</code> anywhere in the
					passage it offers passage names.
				</p>
				{/* Same tab classes the asset and character dialogs use, restyled
				    locally so this dialog does not depend on their CSS. */}
				<Tabs selectedTabClassName="selected">
					<TabList className="sliders-tablist">
						{[
							'Scene',
							'Stage',
							'Characters',
							'Beats',
							'Animation',
							'Links',
							'Reuse'
						].map(label => (
							<Tab className="sliders-tab" key={label}>
								{label}
							</Tab>
						))}
					</TabList>

					<TabPanel>
						<p>
							A passage with a <code>[scene]</code> block in it IS that scene:
							the stage fills the screen and everything outside the block is
							dropped before rendering. One block per passage, ended by{' '}
							<code>[continued]</code> if the passage carries anything else.
						</p>
						<p>
							The block is a snapshot, not a list of commands — it states the
							whole stage, and the engine works out the animation by diffing
							against the stage before it. That is what makes a block
							copy-pasteable.
						</p>
						<KeyTable keys={TOP_LEVEL_KEYS} help={TOP_LEVEL_HELP} />
						<Sample>{CONVERSATION_SAMPLE}</Sample>
					</TabPanel>

					<TabPanel>
						<h3>Entity keys</h3>
						<p>
							Every entry under <code>cast:</code>, <code>props:</code> and{' '}
							<code>entities:</code> takes these. All three share one id space, so
							a prop can hang off a character.
						</p>
						<KeyTable keys={ENTITY_KEYS} help={ENTITY_HELP} />
						<h3>Coordinates</h3>
						<ul>
							<li>Origin is screen centre. x: −1 is the left edge, +1 the right.</li>
							<li>y is UP. Units are normalized, never pixels.</li>
							<li>
								A character&apos;s origin is its FEET: <code>at: 0</code> stands
								centre stage, it does not float.
							</li>
							<li>
								On an entity with <code>of:</code>, a bare <code>at:</code> is
								an x offset and stays level with the parent — not on the floor.
							</li>
						</ul>
						<Sample>{`props:
  table:  {at: -0.3}
  candle: {of: table, at: [0.1, 0.2], z: 2}   # rides with the table`}</Sample>
						<h3>Depth</h3>
						<p>
							One number for the whole stage. Lower on screen draws nearer, so
							depth normally comes from <code>y</code> and lands in 0 to 1;{' '}
							<code>z:</code> overrides that, and nothing partitions it — a{' '}
							<code>z: 2</code> prop is in front of every character. Two sprites
							at the same depth draw in the order they are written. Bubbles sit
							above all of it. The old <code>layer:</code> key still reads, as
							sugar for a <code>z</code> seed.
						</p>
						<h3>Camera</h3>
						<KeyTable keys={CAMERA_KEYS} help={CAMERA_HELP} />
						<Sample>{`camera: {at: [0, 0], zoom: 1}`}</Sample>
						<h3>Music</h3>
						<p>
							<code>music: rain</code> is one looping track.{' '}
							<code>music: {'{'}id: rain, …{'}'}</code> is the same with
							these keys. A map of your own names is parallel tracks, each
							taking them too. Dropping a sound file on the preview writes{' '}
							<code>music:</code> for you.
						</p>
						<KeyTable keys={MUSIC_KEYS} help={MUSIC_HELP} />
						<Sample>{MUSIC_SAMPLE}</Sample>
					</TabPanel>

					<TabPanel>
						<h3>Adding a character</h3>
						<ol>
							<li>
								Story toolbar ▸ <strong>Characters</strong> ▸{' '}
								<strong>New Character</strong>. The id you give it is the name
								scenes use.
							</li>
							<li>
								Add a <strong>pose</strong> per expression or stance — idle,
								angry, wave — each one an image. An animated GIF or WebP just
								plays, and so does a pose made of steps (an image sequence).
							</li>
							<li>
								Set the pose&apos;s <strong>anchors</strong>: <code>bubble</code>{' '}
								is where dialogue hangs off them. Anchors are fractions of the
								character box, so they survive a change of resolution.
							</li>
							<li>
								Back in the scene, put them on stage:{' '}
								<code>cast:</code> then the id.
							</li>
						</ol>
						<Sample>{`cast:
  mira:  {at: -0.4, pose: idle}
  joren: {at: 0.35, pose: idle, flip: true, z: -1}`}</Sample>
						<p>
							Props work the same way but come from the asset library rather
							than the character editor. Dragging an image onto the preview adds
							it for you, and dragging a sprite around the preview writes its{' '}
							<code>at:</code> back into the YAML.
						</p>
						<p>
							An id that is not the asset&apos;s own name needs <code>ref:</code>:{' '}
							<code>{`table: {at: 0, ref: oak-table}`}</code>.
						</p>
					</TabPanel>

					<TabPanel>
						<h3>Beats</h3>
						<p>
							<code>beats:</code> is a list, played top to bottom. A speaker id
							as the key means that character speaks.
						</p>
						<table className="scene-help-keys">
							<tbody>
								<tr>
									<th scope="row">- mira: &quot;text&quot;</th>
									<td>Mira speaks. The bubble hangs off her bubble anchor.</td>
								</tr>
								<tr>
									<th scope="row">
										- mira: {'{'}at: -0.25, say: &quot;text&quot;{'}'}
									</th>
									<td>
										Move, change pose, and speak in one beat. Any entity key
										works alongside <code>say:</code>.
									</td>
								</tr>
								{BEAT_COMMAND_KEYS.map(key => (
									<tr key={key}>
										<th scope="row">- {key}: …</th>
										<td>{BEAT_HELP[key]}</td>
									</tr>
								))}
							</tbody>
						</table>
						<h3>Timing</h3>
						<p>
							A beat with no <code>dur:</code> waits for the reader if it says
							something, and plays straight on if it only stages something.{' '}
							<code>dur:</code> times it instead — and because a beat is the
							animation, the same number is how long its moves take.
						</p>
						<KeyTable keys={BEAT_BODY_KEYS} help={BEAT_BODY_HELP} />
						<p>
							Three layers, narrowest first. A beat&apos;s <code>dur:</code> wins.
							Failing that the scene&apos;s own <code>autoAdvance:</code> sets the
							pace. Failing that it is the reader&apos;s
							<code> sliders.autoAdvance</code>, which they keep across the whole
							story — which is why pacing belongs in the scene.
						</p>
						<Sample>{`autoAdvance: 1.2   # every untimed beat holds 1.2s. 0 waits for a click.

beats:
  - mira: "Held for 1.2 seconds."
  - mira: {say: "Snapped through.", dur: 0.2}`}</Sample>
						<p>
							The two zeros are opposites, because one times a single beat and the
							other is a standing default. <code>dur: 0</code> on a beat means
							&quot;do not dwell here&quot; and plays straight on;{' '}
							<code>autoAdvance: 0</code> on the scene means &quot;let them
							click&quot;.
						</p>
						<h3>Easing</h3>
						<p>
							<code>dur:</code> says how long a change takes;{' '}
							<code>ease:</code> says what shape it takes. Ships with{' '}
							<code>{EASE_NAMES.join(', ')}</code>, and any CSS timing function
							written out in full works too. An unknown name is a warning and
							falls back, so a typo costs the shape of one movement and nothing
							else.
						</p>
						<p>
							A map eases one kind of change differently from another. Its keys
							are what is MOVING, not the entity keys that caused it:{' '}
							<code>{EASE_KINDS.join(', ')}</code>. There is deliberately no way
							to ease one sprite differently from another in the same beat — a
							beat is a moment, and two curves are two beats.
						</p>
						<Sample>{`ease: ease_in_out   # every beat in this scene, unless it says otherwise

beats:
  - mira: {at: 0.4, dur: 0.6, ease: back_out}            # overshoots and settles
  - tav: {at: -0.3, ease: {move: ease_out, scale: linear}}
  - mira: {pose: [{name: step, at: 0.1, ease: linear}]}   # one step's own glide`}</Sample>
						<p>
							Narrowest wins: a pose step&apos;s <code>ease</code>, then the
							beat&apos;s, then the scene&apos;s, then the default for that kind
							of change. Resolved per kind, so a beat naming only{' '}
							<code>move</code> keeps the scene&apos;s curve for everything else.
						</p>
						<h3>Speaking</h3>
						<KeyTable keys={SAY_KEYS} help={SAY_HELP} />
						<h3>Narration, the long way</h3>
						<p>
							<code>box: &quot;text&quot;</code> is the short form. Written as a
							map it takes a style too.
						</p>
						<KeyTable keys={BOX_KEYS} help={BOX_HELP} />
						<h3>Bubble style and placement</h3>
						<p>
							A character can carry its own defaults in the character editor; a
							beat&apos;s own keys merge over them. Styles the renderer does not
							ship CSS for still reach the page as{' '}
							<code>data-style=&quot;name&quot;</code>, so the story stylesheet
							can paint anything.
						</p>
						<KeyTable keys={BUBBLE_KEYS} help={BUBBLE_HELP} />
						<Sample>{BUBBLE_SAMPLE}</Sample>
						<h3>A conversation</h3>
						<Sample>{CONVERSATION_SAMPLE}</Sample>
					</TabPanel>

					<TabPanel>
						<h3>Animation is derived, not authored</h3>
						<p>
							Nothing in the block says &quot;move&quot;. Each beat is a new
							snapshot, and the engine diffs it against the one before to decide
							what animates and for how long. Write where things ARE; the walk
							between comes free.
						</p>
						<table className="scene-help-keys">
							<tbody>
								{Object.entries(DEFAULT_DURATIONS).map(([kind, seconds]) => (
									<tr key={kind}>
										<th scope="row">{kind}</th>
										<td>{seconds}s by default</td>
									</tr>
								))}
							</tbody>
						</table>
						<p>
							A character&apos;s own motion is the pose itself — an animated GIF or
							WebP, or a pose made of steps, loops on its own.
						</p>
						<h3>Effects</h3>
						<p>
							<code>fx:</code> takes a list, either <code>name@amount</code> or{' '}
							<code>{`{id: name, amount: 0.6}`}</code>. A beat can fire one too.
							Known effects: {FX_IDS.join(', ')}.
						</p>
						<Sample>{`fx: [rain@0.6, cold@0.3]

beats:
  - fx: flash
  - wait: 0.4`}</Sample>
					</TabPanel>

					<TabPanel>
						<h3>Link keys</h3>
						<KeyTable keys={LINK_KEYS} help={LINK_HELP} />
						<Sample>{`links:
  stay: {to: Tavern Fight, if: has_weapon, icon: sword, transition: fade}
  go:   Street                # shorthand when the target is all you need`}</Sample>
						<p>
							In a scene passage, a <code>[[link]]</code> written outside the
							block is not drawn — every way out has to be in{' '}
							<code>links:</code>. Full Skeleton fills these in from the links the
							passage already had.
						</p>
						<h3>Write the target inline</h3>
						<p>
							Twine reads <code>[[…]]</code> out of the passage source to draw
							the story map, so write <code>[[stay-&gt;Tavern Fight]]</code>, not
							a bare <code>[[stay]]</code> — and with{' '}
							<strong>no spaces around the arrow</strong>, because Twine does not
							trim the target.
						</p>
						<h3>
							<code>if:</code> needs a variable something sets
						</h3>
						<p>
							A condition names a Chapbook variable. Variables are set in a vars
							section: <code>name: value</code> lines above a <code>--</code>{' '}
							line at the top of a passage. A condition that names a variable no
							passage sets is underlined as an error — including the one in the
							Full Skeleton example, until you set it or drop it.
						</p>
						<Sample>{`has_weapon: true
--
[scene]
links:
  stay: {to: Tavern Fight, if: has_weapon}

[continued]`}</Sample>
						<h3>What a condition can say</h3>
						<p>
							The same <code>if:</code> gates a link, an entity in{' '}
							<code>cast:</code>/<code>props:</code>, and a beat. Names are bare —
							no <code>$</code>. <code>passage.visits</code> counts visits to this
							passage, this one included, so <code>passage.visits == 1</code> is
							the first time. Variables set in this passage&apos;s own vars
							section are already set when the scene draws. The editor preview
							ignores every condition and shows it all.
						</p>
						<Sample>{`if: has_key
if: not has_key          # or "!has_key" — quoted, a bare ! is YAML
if: coins >= 3 and not guard_awake
if: door == "open" or (a || b)

props:
  drone: {at: 0.2, if: passage.visits == 1}   # its beats go with it
beats:
  - bob: {say: "Back again.", if: passage.visits > 1}
  - wait: 1
    if: tense`}</Sample>
					</TabPanel>

					<TabPanel>
						<h3>from, mark</h3>
						<p>
							Any scene can be started from, by the name of its passage —
							matched the way a link is, case aside. A scene with{' '}
							<code>from:</code> is a PATCH over that state instead of a
							snapshot, which flips what an absent key means: without{' '}
							<code>from:</code> it is removed from the stage, with it, it is
							inherited unchanged.
						</p>
						<table className="scene-help-keys">
							<tbody>
								<tr>
									<th scope="row">Tavern Night</th>
									<td>That scene&apos;s state after its last beat.</td>
								</tr>
								<tr>
									<th scope="row">Tavern Night@enter</th>
									<td>Its state before any beat ran.</td>
								</tr>
								<tr>
									<th scope="row">Tavern Night@tense</th>
									<td>
										Its state at the beat marked <code>mark: tense</code>.
									</td>
								</tr>
							</tbody>
						</table>
						<Sample>{PATCH_SAMPLE}</Sample>
						<p>
							The toolbar writes these: <strong>Scene ▸ From … (template)</strong>{' '}
							inserts a patch pointing at the last scene you edited, and{' '}
							<strong>Scene ▸ Copy of Last Scene</strong> inserts a copy of it.
							<strong> Scene ▸ Insert Empty Scene</strong> writes just the block
							and a <code>bg:</code> (the last one this story used, else the first
							backdrop in the library, else the DEMO pack&apos;s) and opens the
							scene editor.
						</p>
					</TabPanel>
				</Tabs>
			</div>
		</DialogCard>
	);
};
