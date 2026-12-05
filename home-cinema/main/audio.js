// ============================================================
// main/audio.js
// Audio tracks inside a video. Lists them, and converts one on the fly
// (while you watch) for formats the player cannot decode by itself,
// such as E-AC-3 (Dolby Digital Plus), AC-3 and DTS.
// ============================================================

const { spawn } = require('child_process');
const { FFMPEG, runFfmpeg, langName } = require('./ffmpeg');

// Audio the player can decode by itself. Everything else is converted.
const PLAYABLE = /^(aac|mp3|opus|vorbis|flac|pcm_)/;

const CODEC_NAMES = {
  eac3: 'E-AC-3',
  ac3: 'AC-3',
  dts: 'DTS',
  truehd: 'TrueHD',
  aac: 'AAC',
  mp3: 'MP3',
  opus: 'Opus',
  vorbis: 'Vorbis',
  flac: 'FLAC'
};

// Reads ffmpeg's "-i" report and lists the audio streams in order.
function parseAudioStreams(report) {
  const out = [];
  let curStream = null;

  for (const line of report.split(/\r?\n/)) {
    const m = /^\s*Stream #\d+:\d+(?:\[[^\]]*\])?(?:\((\w+)\))?: (\w+): (.*)$/.exec(line);

    if (m) {
      if (m[2] === 'Audio') {
        const info = m[3];
        const layout = /,\s*(mono|stereo|\d(?:\.\d)?(?:\([^)]*\))?)\s*,/.exec(info);
        const codec = info.split(/[\s,(]/)[0];

        curStream = {
          n: out.length,                        // index for -map 0:a:n
          lang: m[1] || '',
          codec,
          codecName: CODEC_NAMES[codec] || codec.toUpperCase(),
          playable: PLAYABLE.test(codec),
          channels: layout ? layout[1].replace(/\(.*\)/, '') : '',
          def: /\(default\)/.test(info),
          title: ''
        };

        out.push(curStream);
      } else {
        curStream = null;
      }

      continue;
    }

    if (/^\s*Chapter #/.test(line)) curStream = null;

    if (curStream) {
      const t = /^\s+title\s*:\s*(.+)$/.exec(line);
      if (t) curStream.title = t[1].trim();
    }
  }

  return out;
}

async function listAudio(file) {
  const info = await runFfmpeg(['-hide_banner', '-i', file], 30000);

  return {
    streams: parseAudioStreams(info.err),
    missing: info.missing
  };
}

function audioLabel(stream) {
  const name = langName(stream.lang) || `Track ${stream.n + 1}`;

  return stream.title && stream.title.toLowerCase() !== name.toLowerCase()
    ? `${name} – ${stream.title}`
    : name;
}

// ----- Converting on the fly -----

let encoderPromise = null;

// Opus (or Vorbis) plays in every browser, so the converted sound is
// always playable. Picks the best encoder this ffmpeg has.
function pickEncoder() {
  if (!encoderPromise) {
    encoderPromise = runFfmpeg(['-hide_banner', '-encoders'], 15000).then(r => {
      const has = name => new RegExp(`\\s${name}\\s`).test(r.out);

      if (has('libopus')) return ['-c:a', 'libopus', '-b:a', '160k'];
      if (has('libvorbis')) return ['-c:a', 'libvorbis', '-q:a', '5'];
      if (has('opus')) return ['-c:a', 'opus', '-strict', '-2', '-b:a', '160k'];

      return null;
    });
  }

  return encoderPromise;
}

const liveJobs = new Set();

// Starts converting audio track n of a video, from second `start` onward,
// and returns a stream of Ogg audio. The conversion stops when the stream
// is closed or the signal is aborted (the player moved on).
async function streamAudio(file, n, start, signal) {
  const encoder = await pickEncoder();

  if (!encoder) return null;

  const args = [
    '-hide_banner', '-loglevel', 'error', '-nostdin',
    ...(start > 0 ? ['-ss', start.toFixed(3)] : []),
    '-i', file,
    '-map', `0:a:${n}`, '-vn', '-sn', '-dn',
    '-ac', '2',
    ...encoder,
    '-f', 'ogg', 'pipe:1'
  ];

  const proc = spawn(FFMPEG, args, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore']
  });

  proc.on('error', () => {});               // for example: ffmpeg is missing
  proc.on('close', () => liveJobs.delete(proc));

  liveJobs.add(proc);

  const stop = () => proc.kill();

  proc.stdout.on('close', stop);

  if (signal) signal.addEventListener('abort', stop, { once: true });

  return proc.stdout;
}

// Stops every conversion that is still running (used when the app closes).
function cancelAllAudio() {
  for (const proc of liveJobs) proc.kill();

  liveJobs.clear();
}

module.exports = {
  listAudio,
  audioLabel,
  streamAudio,
  cancelAllAudio
};
