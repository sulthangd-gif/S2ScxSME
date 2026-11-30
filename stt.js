// Speech-to-Text adapter. Swap createBrowserSTT for Whisper / Sarvam / Google / Azure by implementing the same shape:
//   const stt = createXSTT({ lang, hints, onInterim(text), onFinal({text, confidence}), onEnd(), onError(msg) })
//   stt.start(); stt.stop();
// NOTE: the browser Web Speech API does not accept audio constraints, so noise suppression / echo cancellation
// can't be forced here. A server STT adapter should capture with getUserMedia({audio:{noiseSuppression:true,echoCancellation:true}}).

export function browserSTTSupported() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function createBrowserSTT({ lang = 'en-IN', onInterim, onFinal, onEnd, onError }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  let final = null;
  return {
    start() {
      if (!SR) { onError?.('unsupported'); return; }
      final = null;
      rec = new SR();
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        let text = '';
        for (const r of e.results) {
          text += r[0].transcript;
          if (r.isFinal) final = { text: text.trim(), confidence: r[0].confidence || null };
        }
        onInterim?.(text);
      };
      rec.onerror = (e) => onError?.(e.error);
      rec.onend = () => { onEnd?.(); if (final) onFinal?.(final); };
      try { rec.start(); } catch (e) { onError?.(String(e)); }
    },
    stop() { try { rec && rec.stop(); } catch { /* already stopped */ } },
  };
}
