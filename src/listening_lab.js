(function () {
  'use strict';

  const RATES = [0.75, 0.9, 1, 1.15, 1.25];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  const timeLabel = seconds => {
    const whole = Math.floor(Math.max(0, seconds || 0));
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
  };

  function heardToEnd(audio) {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0 || !audio.played) return false;
    let position = 0;
    for (let i = 0; i < audio.played.length; i++) {
      if (audio.played.start(i) > position + .25) return false;
      position = Math.max(position, audio.played.end(i));
    }
    return position >= audio.duration - .25;
  }

  function reviewMarkup(clip) {
    const { starts } = clip.timing;
    const transcript = clip.lines.map((line, index) => '<li class="lab-line" data-line="' + index + '">' +
      '<button class="lab-replay" type="button" data-replay="' + index + '" aria-label="重听第 ' + (index + 1) + ' 句">' +
      '<span>' + timeLabel(starts[index]) + '</span><small>重听</small></button>' +
      '<div>' + (line.speaker ? '<small class="lab-speaker" lang="en">' + escape(line.speaker) + '</small>' : '') +
      '<p class="lab-line-en" lang="en">' + escape(line.en) + '</p><p class="lab-line-zh">' + escape(line.zh) + '</p></div></li>').join('');
    const sentences = clip.sentences.map(item => '<article class="lab-analysis-card"><div class="lab-analysis-heading"><h3>' + escape(item.title) +
      '</h3><button class="btn sm ghost" type="button" data-replay="' + item.line + '">重听 ' + timeLabel(starts[item.line]) + '</button></div>' +
      '<blockquote lang="en">' + escape(clip.lines[item.line].en) + '</blockquote><dl class="lab-parts">' +
      item.parts.map(([fragment, role]) => '<div><dt lang="en">' + escape(fragment) + '</dt><dd>' + escape(role) + '</dd></div>').join('') +
      '</dl><p class="lab-note">' + escape(item.note) + '</p></article>').join('');
    const grammar = clip.grammar.map(item => '<article class="lab-analysis-card"><h3>' + escape(item.title) + '</h3>' +
      '<p class="lab-pattern">' + escape(item.pattern) + '</p><blockquote lang="en">' + escape(item.example) +
      '</blockquote><p class="lab-note">' + escape(item.note) + '</p></article>').join('');
    return '<section class="lab-study-section" aria-labelledby="lab-transcript-title">' +
      '<h2 id="lab-transcript-title" tabindex="-1"><span lang="en">Transcript</span><small>原文与对照</small></h2>' +
      '<ol class="lab-transcript">' + transcript + '</ol></section>' +
      '<section class="lab-study-section" aria-labelledby="lab-sentences-title"><h2 id="lab-sentences-title">' +
      '<span lang="en">Close Reading</span><small>长难句拆解</small></h2><div class="lab-analysis-grid">' + sentences + '</div></section>' +
      '<section class="lab-study-section" aria-labelledby="lab-grammar-title"><h2 id="lab-grammar-title">' +
      '<span lang="en">Grammar Notes</span><small>语法分析</small></h2><div class="lab-analysis-grid">' + grammar + '</div></section>' +
      (clip.reference ? '<p class="small lab-source">科普背景 <a href="' + escape(clip.reference) +
        '" target="_blank" rel="noopener noreferrer">美国环境保护署 EPA</a></p>' : '');
  }

  function mountListeningLab(root, clips, options) {
    const completed = new Set(clips.filter(clip => options.completed?.[clip.id]).map(clip => clip.id));
    let selected = clips.find(clip => clip.id === options.selected) || clips[0];
    let rate = RATES.includes(options.rate) ? options.rate : 1;
    let audio = null, segmentEnd = null, segmentTimer = 0, highlighted = -1;
    let play, scrubber, elapsed, total, reviewButton, status, waveform;

    root.innerHTML = '<header class="lab-head"><h1 lang="en">Listening Lab</h1><p>听力精练 · 先完整听一遍，再对照原文和解析。</p></header>' +
      '<div class="lab-layout"><section class="lab-player card" aria-label="音频播放器"></section>' +
      '<aside class="lab-library card" aria-labelledby="lab-library-title"></aside>' +
      '<div class="lab-study" id="lab-study"></div></div>';
    const player = root.querySelector('.lab-player');
    const library = root.querySelector('.lab-library');
    const study = root.querySelector('.lab-study');

    function renderLibrary() {
      library.innerHTML = '<header class="lab-library-head"><h2 id="lab-library-title" lang="en">Audio Library</h2>' +
        '<span class="small">' + completed.size + ' / ' + clips.length + ' 已听完</span></header><ul class="lab-list">' +
        clips.map(clip => '<li><button type="button" data-track="' + escape(clip.id) + '"' +
          (clip === selected ? ' aria-current="true"' : '') + '><span class="lab-track-title" lang="en">' + escape(clip.title) + '</span>' +
          '<span class="lab-track-details">' + escape(clip.titleZh) + ' <span aria-hidden="true">·</span> ' + escape(clip.level) +
          '</span><span class="lab-track-time">' + timeLabel(clip.timing.duration) +
          (completed.has(clip.id) ? '<small>已听完</small>' : '') + '</span></button></li>').join('') +
        '</ul><p class="lab-library-note small">原创练习材料 · 合成英语配音 · 可离线播放</p>';
    }

    function renderStudy() {
      study.innerHTML = completed.has(selected.id) ? reviewMarkup(selected) :
        '<div class="lab-locked"><strong>原文与解析将在首听结束后解锁</strong><p>先根据音频抓主题和关键细节。暂停和调速不会清空本次进度。</p></div>';
      highlighted = -1;
    }

    function refreshPlayer() {
      if (!audio) return;
      clearTimeout(segmentTimer);
      const seconds = audio.currentTime || 0;
      if (segmentEnd !== null && !audio.paused && !audio.seeking) {
        const remaining = segmentEnd - seconds;
        if (remaining <= 0) {
          segmentEnd = null;
          audio.pause();
        } else {
          segmentTimer = setTimeout(refreshPlayer, Math.max(16, remaining * 1000 / audio.playbackRate));
        }
      }
      const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : selected.timing.duration;
      const progress = Math.max(0, Math.min(1, seconds / duration));
      const playing = !audio.paused && !audio.ended;
      play.textContent = playing ? '暂停' : audio.ended ? '从头播放' : '播放';
      elapsed.textContent = timeLabel(seconds);
      total.textContent = timeLabel(duration);
      scrubber.max = String(duration);
      scrubber.value = String(seconds);
      scrubber.setAttribute('aria-valuetext', timeLabel(seconds) + ' / ' + timeLabel(duration));
      waveform.style.setProperty('--lab-progress', (progress * 100).toFixed(2) + '%');
      if (!completed.has(selected.id)) return;
      const { starts, ends } = selected.timing;
      const active = starts.findIndex((start, i) => seconds >= start && seconds < ends[i]);
      if (active === highlighted) return;
      if (highlighted >= 0) study.querySelector('[data-line="' + highlighted + '"]')?.classList.remove('is-current');
      highlighted = active;
      if (active >= 0) study.querySelector('[data-line="' + active + '"]')?.classList.add('is-current');
    }

    function releaseAudio() {
      clearTimeout(segmentTimer);
      const previous = audio;
      audio = null;
      if (previous) {
        previous.pause();
        previous.removeAttribute('src');
        previous.load();
      }
    }

    function showTrack(clip) {
      releaseAudio();
      selected = clip;
      segmentEnd = null;
      const unlocked = completed.has(clip.id);
      player.innerHTML = '<div class="lab-player-kicker"><span lang="en">' + escape(clip.format) + '</span><span>' + escape(clip.level) + '</span></div>' +
        '<h2 id="lab-episode-title" lang="en">' + escape(clip.title) + '</h2><p class="lab-episode-sub">' + escape(clip.titleZh) +
        ' <span aria-hidden="true">·</span> ' + escape(clip.focus) + '</p>' +
        '<div class="lab-waveform" aria-hidden="true">' + clip.timing.peaks.map(peak => '<i style="--peak:' + peak + '%"></i>').join('') + '</div>' +
        '<div class="lab-timeline"><span data-elapsed>0:00</span><input class="lab-scrubber" type="range" min="0" max="' + clip.timing.duration +
        '" value="0" step="0.05" aria-label="播放进度"' + (unlocked ? '' : ' disabled') + '><span data-total>' + timeLabel(clip.timing.duration) + '</span></div>' +
        '<div class="lab-controls"><button class="btn pri lab-play" type="button" data-lab-action="play">播放</button>' +
        '<label class="lab-rate">语速 <select aria-label="播放速度" data-lab-rate>' +
        RATES.map(value => '<option value="' + value + '"' + (value === rate ? ' selected' : '') + '>' + value + '×</option>').join('') +
        '</select></label><button class="btn ghost lab-read" type="button" data-lab-action="read"' + (unlocked ? '' : ' hidden') +
        '>查看原文与解析 ↓</button></div>' +
        '<p class="lab-status small" role="status">' + (unlocked ? '已完成首听，可拖动进度条和逐句重听。' : '首听期间可暂停、调速。完整播放后开放拖动和逐句重听。') + '</p>';

      play = player.querySelector('[data-lab-action="play"]');
      scrubber = player.querySelector('.lab-scrubber');
      elapsed = player.querySelector('[data-elapsed]');
      total = player.querySelector('[data-total]');
      reviewButton = player.querySelector('[data-lab-action="read"]');
      status = player.querySelector('.lab-status');
      waveform = player.querySelector('.lab-waveform');
      renderLibrary();
      renderStudy();

      if (typeof Audio !== 'function') {
        play.disabled = true;
        status.textContent = '当前浏览器无法播放音频。';
        return;
      }
      const media = new Audio();
      audio = media;
      media.preload = 'metadata';
      media.defaultPlaybackRate = rate;
      ['loadedmetadata', 'timeupdate', 'seeked', 'play', 'pause', 'ratechange'].forEach(event =>
        media.addEventListener(event, () => { if (audio === media) refreshPlayer(); }));
      media.addEventListener('error', () => {
        if (audio === media) status.textContent = '音频暂时无法播放，可点击播放重试。';
      });
      media.addEventListener('ended', () => {
        if (audio !== media) return;
        segmentEnd = null;
        if (!completed.has(clip.id)) {
          if (!heardToEnd(media)) {
            status.textContent = '还有未听完的部分。请从头听完，再打开原文与解析。';
            refreshPlayer();
            return;
          }
          completed.add(clip.id);
          options.onComplete(clip.id);
          status.textContent = '首听完成。原文、长难句和语法分析已解锁。';
          scrubber.disabled = false;
          reviewButton.hidden = false;
          const focusWasInLibrary = library.contains(document.activeElement);
          renderLibrary();
          if (focusWasInLibrary) library.querySelector('[aria-current="true"]')?.focus();
          renderStudy();
        }
        refreshPlayer();
      });
      media.src = 'data:audio/mpeg;base64,' + clip.audio;
      media.playbackRate = rate;
    }

    function startPlayback() {
      const media = audio;
      if (!media) return;
      media.play().catch(error => {
        if (audio === media && error.name !== 'AbortError') status.textContent = '音频暂时无法播放，可点击播放重试。';
      });
    }

    function click(event) {
      const button = event.target.closest('button');
      if (!button || !root.contains(button)) return;
      if (button.dataset.track) {
        const clip = clips.find(item => item.id === button.dataset.track);
        if (clip && clip !== selected) {
          showTrack(clip);
          options.onSelect(clip.id);
          library.querySelector('[aria-current="true"]')?.focus();
        }
      } else if (button.dataset.labAction === 'read') {
        const title = study.querySelector('#lab-transcript-title');
        title?.scrollIntoView({ block: 'start' });
        title?.focus({ preventScroll: true });
      } else if (audio && button.dataset.labAction === 'play') {
        if (!audio.paused) { audio.pause(); return; }
        if (audio.error) audio.load();
        if (audio.ended) audio.currentTime = 0;
        startPlayback();
      } else if (audio && completed.has(selected.id) && button.dataset.replay !== undefined) {
        const index = Number(button.dataset.replay);
        const { starts, ends } = selected.timing;
        if (starts[index] === undefined) return;
        audio.currentTime = starts[index];
        segmentEnd = ends[index] + .04;
        startPlayback();
        refreshPlayer();
      }
    }

    function seek(event) {
      if (audio && event.target === scrubber && completed.has(selected.id)) {
        segmentEnd = null;
        audio.currentTime = Number(scrubber.value);
        refreshPlayer();
      }
    }

    function changeRate(event) {
      if (!audio || !event.target.matches('[data-lab-rate]')) return;
      const value = Number(event.target.value);
      if (!RATES.includes(value)) return;
      rate = value;
      audio.defaultPlaybackRate = audio.playbackRate = value;
      options.onRate(value);
    }

    root.addEventListener('click', click);
    root.addEventListener('input', seek);
    root.addEventListener('change', changeRate);
    showTrack(selected);
    return {
      destroy() {
        releaseAudio();
        root.removeEventListener('click', click);
        root.removeEventListener('input', seek);
        root.removeEventListener('change', changeRate);
      },
    };
  }

  window.mountListeningLab = mountListeningLab;
})();
