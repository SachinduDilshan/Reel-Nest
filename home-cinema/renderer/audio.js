// ============================================================
// audio.js
// Audio tracks: sound the player cannot decode by itself (E-AC-3, AC-3, DTS...)
// is converted while you watch, plus language switching, your own audio file,
// keeping extra audio in step with the video, volume and mute.
// ============================================================

/* ----- extra audio next to the video ----- */

// Extra audio is either a track converted while you watch (ext.live) or an
// audio file you picked yourself. The video is muted while it plays.

let gating = false;     // the video is held for a moment while converted audio starts
let gateT;
let prepT;
let prepShown = false;
let seekT;
let lastRestart = 0;

// A small notice, only if starting the converted audio takes a while.
function showPrep(on) {
  const e = $('#perr');

  if (on) {
    e.innerHTML = '<b>Preparing audio…</b><p class="cs" style="margin-top:6px">This track is being converted for playback.</p>';
    e.classList.remove('hidden');
    prepShown = true;
  } else if (prepShown) {
    e.classList.add('hidden');
    prepShown = false;
  }
}

// media://audio/<video>?n=<track>&ss=<start second>   (see main/media-protocol.js)
function audioStreamUrl(id, n, start) {
  return `media://audio/${encodeURIComponent(id)}?n=${n}&ss=${start.toFixed(3)}`;
}

// Where in the converted stream the picture is right now.
const liveTime = () => v.currentTime - audioDelay - (ext ? ext.base : 0);

// Your own audio file: jump to the same moment as the video.
function syncA() {
  if (!ext || ext.live) return;

  A.currentTime = Math.max(0, v.currentTime - audioDelay);
}

// Called while the video plays: bring the audio back in step if it drifted.
function checkDrift() {
  if (!ext || A.paused || gating) return;

  if (ext.live) {
    // A converted stream can't be nudged, so it is restarted (rarely needed).
    if (Math.abs(A.currentTime - liveTime()) > 1.2 && Date.now() - lastRestart > 4000) {
      loadLive(false);
    }
  } else if (Math.abs(A.currentTime - (v.currentTime - audioDelay)) > 0.35) {
    syncA();
  }
}

// After changing the audio delay.
function applyAudioDelay() {
  if (!ext) return;

  if (ext.live) loadLive(false);
  else syncA();
}

// Lets go of the video once the converted audio is playing.
function releaseGate() {
  if (!gating) return;

  gating = false;
  clearTimeout(gateT);
  clearTimeout(prepT);
  showPrep(false);

  v.play().catch(() => {});
}

// (Re)starts the converted audio at the moment the video is at.
// `gate` holds the picture for a moment so sound and picture begin together.
function loadLive(gate) {
  if (!ext || !ext.live || !cur) return;

  const start = Math.max(0, v.currentTime - audioDelay);

  ext.base = start;
  lastRestart = Date.now();

  A.src = audioStreamUrl(cur.id, ext.stream, start);
  A.volume = v.volume;
  A.playbackRate = v.playbackRate;

  clearTimeout(gateT);

  if (gate && !v.paused) {
    gating = true;
    v.pause();
    gateT = setTimeout(releaseGate, 8000);     // never hold the picture for long

    clearTimeout(prepT);
    prepT = setTimeout(() => showPrep(true), 600);
  }

  if (!v.paused || gating) A.play().catch(() => {});
}

// Plays track n of this video, converted while you watch.
function startLive(n, gate) {
  if (!cur) return;

  const st = audioStreams[n];

  ext = { name: st ? st.label : `Track ${n + 1}`, stream: n, live: true, base: 0 };
  audioDelay = 0;

  A.muted = false;
  v.muted = true;            // silence the video's own sound (missing or another track)

  loadLive(gate);

  updateBtn();
  renderMenu();
}

A.addEventListener('playing', () => { if (gating) releaseGate(); });

function clearExt() {
  if (!ext && !A.getAttribute('src')) return;

  clearTimeout(seekT);
  clearTimeout(gateT);
  clearTimeout(prepT);
  showPrep(false);

  const wasHolding = gating;

  gating = false;
  ext = null;
  audioDelay = 0;

  A.pause();
  A.removeAttribute('src');
  A.load();
  A.muted = false;

  v.muted = false;

  if (wasHolding) v.play().catch(() => {});

  updateBtn();
}

// Plays an audio file you picked next to the (muted) video.
function startExt(name, url, stream = null) {
  clearTimeout(seekT);
  clearTimeout(gateT);
  clearTimeout(prepT);
  showPrep(false);

  gating = false;

  ext = { name, stream };

  A.src = url;
  A.volume = v.volume;
  A.playbackRate = v.playbackRate;
  A.muted = false;

  A.onloadedmetadata = () => {
    syncA();
    if (!v.paused) A.play().catch(() => {});
  };

  v.muted = true;   // silence the original audio

  updateBtn();
  renderMenu();
}

async function pickAudio() {
  const r = await api.pickAudio();

  if (!r) return;

  startExt(r.name, r.url);
}

A.onerror = () => {
  if (!ext) return;

  const live = ext.live;

  clearExt();

  flash(
    live
      ? 'Could not play that audio track.'
      : 'That audio can’t be played. For your own files, try MP3, AAC, M4A, OGG, FLAC or WAV.',
    'audio'
  );
};

/* ----- the extra audio follows the video ----- */

v.addEventListener('play', () => { if (ext && !gating) A.play().catch(() => {}); });
v.addEventListener('pause', () => { if (!gating) A.pause(); });
v.addEventListener('waiting', () => { if (!gating) A.pause(); });

v.addEventListener('playing', () => {
  if (!ext || gating) return;

  if (!ext.live) syncA();

  A.play().catch(() => {});
});

// After a jump in the video, restart the converted audio there.
v.addEventListener('seeked', () => {
  if (!ext) return;

  if (ext.live) {
    clearTimeout(seekT);
    seekT = setTimeout(() => loadLive(!v.paused), 120);
  } else {
    syncA();
  }
});

v.addEventListener('ratechange', () => { A.playbackRate = v.playbackRate; });

/* ----- which track is which ----- */

// Which track the video plays by itself.
function nativeAudio() {
  const at = v.audioTracks ? [...v.audioTracks] : [];
  const on = at.findIndex(t => t.enabled);

  if (on >= 0 && on < audioStreams.length) return on;

  const d = audioStreams.findIndex(s => s.def);

  return d >= 0 ? d : 0;
}

async function loadAudioList(it) {
  let r;

  try {
    r = await api.audioList(it.id);
  } catch {
    r = { streams: [] };
  }

  if (cur !== it) return;

  audioStreams = r.streams || [];

  // The player can't decode this track (for example E-AC-3 or DTS), so the
  // video would play without sound. Convert it while watching instead.
  const nat = audioStreams[nativeAudio()];

  if (nat && !nat.playable && !ext) {
    startLive(nativeAudio(), true);
    return;
  }

  if (menuOpen()) renderMenu();
}

// Choosing a language (or format) in the Audio tab.
function selectAudioStream(n) {
  if (!cur) return;

  const st = audioStreams[n];

  // The video's own sound: just un-mute it.
  if (n === nativeAudio() && st && st.playable) {
    clearExt();
    renderMenu();
    return;
  }

  if (ext && ext.live && ext.stream === n) return;

  startLive(n, true);
}

/* ----- volume and mute ----- */

const setVol = x => {
  v.volume = x;
  A.volume = x;
  $('#vol').value = x;
};

const updateMuteIcon = () =>
  $('#mute').classList.toggle('off', (ext ? A.muted : v.muted) || v.volume === 0);

v.addEventListener('volumechange', updateMuteIcon);
A.addEventListener('volumechange', updateMuteIcon);

const toggleMute = () => {
  if (ext) A.muted = !A.muted;
  else v.muted = !v.muted;
};
