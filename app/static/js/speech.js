// Speech Recognition Controller (Web Speech API)

class SpeechManager {
  constructor() {
    this.recognition = null;
    this.isListening = false;
    this.language = 'zh-TW';
    this.onInterimResult = null;
    this.onFinalResult = null;
    this.onError = null;
    this.manualStop = false;
    this.supported = 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;
  }

  init(language = 'zh-TW') {
    if (!this.supported) {
      console.warn('Web Speech API is not supported in this browser.');
      return false;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.recognition = new SpeechRec();
    this.language = language;
    this.recognition.lang = language;
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.maxAlternatives = 1;

    this.recognition.onstart = () => {
      this.isListening = true;
      console.log('Speech recognition started');
    };

    this.recognition.onresult = (event) => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }

      if (interimTranscript && this.onInterimResult) {
        this.onInterimResult(interimTranscript);
      }

      if (finalTranscript && this.onFinalResult) {
        this.onFinalResult(finalTranscript.trim());
      }
    };

    this.recognition.onerror = (event) => {
      console.warn('Speech recognition error:', event.error);
      if (event.error === 'not-allowed') {
        if (this.onError) this.onError('麥克風權限被拒絕，請在瀏覽器網址列開啟權限。');
      } else if (event.error === 'network') {
        if (this.onError) this.onError('語音識別網路異常，請檢查連線。');
      }
    };

    this.recognition.onend = () => {
      this.isListening = false;
      // Auto-restart if not manually stopped (browsers often end recognition after silence)
      if (!this.manualStop && window.AudioManager && window.AudioManager.isRecording && !window.AudioManager.isPaused) {
        console.log('Restarting speech recognition...');
        try {
          this.recognition.start();
        } catch (e) {
          setTimeout(() => {
            if (!this.manualStop && window.AudioManager.isRecording) {
              try { this.recognition.start(); } catch (_) {}
            }
          }, 300);
        }
      }
    };

    return true;
  }

  setLanguage(lang) {
    this.language = lang;
    if (this.recognition) {
      this.recognition.lang = lang;
      if (this.isListening) {
        this.stop();
        setTimeout(() => this.start(), 200);
      }
    }
  }

  start() {
    if (!this.recognition) {
      this.init(this.language);
    }
    if (!this.recognition) return;

    this.manualStop = false;
    try {
      this.recognition.start();
    } catch (err) {
      console.warn('Speech recognition start error:', err);
    }
  }

  pause() {
    this.manualStop = true;
    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch (_) {}
    }
  }

  resume() {
    this.manualStop = false;
    if (this.recognition && !this.isListening) {
      try {
        this.recognition.start();
      } catch (_) {}
    }
  }

  stop() {
    this.manualStop = true;
    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch (_) {}
    }
  }
}

window.SpeechManager = new SpeechManager();
