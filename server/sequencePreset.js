// Writes a Premiere sequence preset (.sqpreset) for a size and frame rate.
//
// A sequence made by the panel used to start from Premiere's default preset (29.97 fps with the
// 29.97 timecode display) and have its frame rate changed afterwards. Premiere only lets a script
// pick a few timecode displays, so a 60 fps sequence kept counting at the 29.97 pace: the time in
// the Program Monitor ran about twice as fast as real seconds. A preset carries the frame rate and
// the matching timecode display together, so a sequence made from one counts correctly.
//
// The format is Premiere's own (the same XML as the presets in its SequencePresets folder).

const fs = require("fs");
const os = require("os");
const path = require("path");

const TICKS_PER_SECOND = 254016000000;
// frame rate -> [ticks per frame, Premiere's timecode display code for that rate]
const RATES = {
  23.976: [10594584000, 110],
  24: [10584000000, 100],
  25: [10160640000, 101],
  29.97: [8475667200, 102],
  30: [8467200000, 104],
  50: [5080320000, 105],
  59.94: [4237833600, 106],
  60: [4233600000, 108],
};

const AUDIO_TRACK = '{"mAssign":0,"mAudioSends":[],"mChannelType":1,"mIsOpen":false,"mIsSubmix":false,"mKeyframeMode":true,"mLocked":false,"mMatrix":[],"mMute":false,"mName":"","mPan":0,"mPannerAssignments":[],"mSolo":false,"mSyncLock":true,"mTargeted":false,"mTrackID":-1,"mVolume":1}';

function presetXml(width, height, fps) {
  const [ticks, display] = RATES[fps];
  const label = `Clip-n-Shipper ${width}x${height} ${fps} fps`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<PremiereData Version="3">
	<SequencePreset ObjectRef="1"/>
	<SequencePreset ObjectID="1" ClassID="5e73dd7e-4f86-4917-80eb-08ddb2f4a5f3" Version="9">
		<VideoTimeDisplay>${display}</VideoTimeDisplay>
		<AudioTimeDisplay>200</AudioTimeDisplay>
		<VideoFrameRate>${ticks}</VideoFrameRate>
		<VideoFrameSize>0,0,${width},${height}</VideoFrameSize>
		<AudioFrameRate>5292000</AudioFrameRate>
		<AudioChannelType>1</AudioChannelType>
		<VideoFieldType>0</VideoFieldType>
		<ImmersiveVideoVRConfiguration>{"ambisonicsHRIR":"","ambisonicsMonitoringType":0,"capturedHorizontalView":0,"capturedVerticalView":0,"fieldOfHorizontalView":108,"fieldOfVerticalView":108,"projectionType":0,"stereoscopicEye":0,"stereoscopicType":0,"version":3}</ImmersiveVideoVRConfiguration>
		<WorkingColorSpace>{"baseColorProfile":{"colorProfileName":"BT.709 RGB Full"},"baseProfileType":1}</WorkingColorSpace>
		<Names Version="1">
			<NameItem Version="1" Index="0">
				<First>en_US</First>
				<Second>${label}</Second>
			</NameItem>
		</Names>
		<Descriptions Version="1">
			<DescriptionItem Version="1" Index="0">
				<First>en_US</First>
				<Second>${width}x${height}, ${fps} frames per second. Made by Clip-n-Shipper.</Second>
			</DescriptionItem>
		</Descriptions>
		<EditingModeGUID.Mac>795454d9-d3c2-429d-9474-923ab13b7018</EditingModeGUID.Mac>
		<EditingModeGUID.Win>9678AF98-A7B7-4bdb-B477-7AC9C8DF4A4E</EditingModeGUID.Win>
		<PreviewPresetFileName.Mac>QuickTime</PreviewPresetFileName.Mac>
		<PreviewPresetVideoCodec.Mac>1634755443</PreviewPresetVideoCodec.Mac>
		<PreviewPresetFileName.Win>QuickTime</PreviewPresetFileName.Win>
		<PreviewPresetVideoCodec.Win>1634755443</PreviewPresetVideoCodec.Win>
		<VideoPixelAspectRatio>1,1</VideoPixelAspectRatio>
		<VideoUseMaxBitDepth>false</VideoUseMaxBitDepth>
		<VideoUseMaxRenderQuality>false</VideoUseMaxRenderQuality>
		<VideoAllowLinearCompositing>true</VideoAllowLinearCompositing>
		<AdaptiveNumChannels>2</AdaptiveNumChannels>
		<InitialNumberOfVideoTracks>3</InitialNumberOfVideoTracks>
		<AudioTracks>[${[AUDIO_TRACK, AUDIO_TRACK, AUDIO_TRACK, AUDIO_TRACK].join(",")}]</AudioTracks>
		<VideoTracks>[]</VideoTracks>
		<PreviewVideoFrameSize>0,0,${width},${height}</PreviewVideoFrameSize>
		<SequenceWorkingColorSpace>{"workingSpaceConfigVersion":1,"workingSpaceID":"BT.709 RGB Full","workingSpaceIsLinearized":0}</SequenceWorkingColorSpace>
		<AutoToneMapEnabled>true</AutoToneMapEnabled>
	</SequencePreset>
</PremiereData>
`;
}

// Returns the path of the preset file for this size and rate (written if it isn't there yet).
function writePreset({ width, height, fps }, dir = path.join(os.tmpdir(), "clip-n-shipper-presets")) {
  const w = Number(width);
  const h = Number(height);
  const rate = Number(fps);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 16 || h < 16 || w > 16384 || h > 16384) throw new Error("bad size");
  if (!RATES[rate]) throw new Error("unsupported frame rate " + fps);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `clip-n-shipper_${w}x${h}_${rate}.sqpreset`);
  fs.writeFileSync(file, presetXml(w, h, rate), "utf8");
  return file;
}

module.exports = { writePreset, presetXml, RATES, TICKS_PER_SECOND };
