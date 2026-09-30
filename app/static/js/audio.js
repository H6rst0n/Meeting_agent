// Audio Recording and Waveform Visualizer

class AudioManager {
  constructor() {
    this.mediaStream = null;
    this.mediaRecorder = null;
    this.audioChunks = [];
    this.audioBlob = null;
    this.audioContext = null;
    this.analyser = null;
    this.dataArray = null;
    this.animFrameId = null;
    this.wakeLock = null;
    this.isRecording = false;
    this.isPaused = false;
  }

  async requestWakeLock() {
    if ('wakeLock' in navigator) {
      try {
        this.wakeLock = await navigator.wakeLock.request('screen');
        console.log('Screen Wake Lock acquired');
      } catch (err) {
        console.warn('Wake Lock request failed:', err);
      }
    }
  }

  releaseWakeLock() {
    if (this.wakeLock) {
      this.wakeLock.release().then(() => {
        this.wakeLock = null;
        console.log('Screen Wake Lock released');
      }).catch(console.warn);
    }
  }

  async startRecording(canvasElement) {
    if (this.isRecording) return;

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
    } catch (err) {
      console.error('Microphone access denied:', err);
      throw new Error('無法存取麥克風，請檢查瀏覽器麥克風權限或是否處於 HTTPS / localhost 環境。');
    }

    // Screen wake lock for mobile
    await this.requestWakeLock();

    // Setup MediaRecorder
    this.audioChunks = [];
    let mimeType = 'audio/webm;codecs=opus';
    if (!MediaRecorder.isTypeSupported(mimeType)) {
      if (MediaRecorder.isTypeSupported('audio/mp4')) {
        mimeType = 'audio/mp4';
      } else if (MediaRecorder.isTypeSupported('audio/webm')) {
        mimeType = 'audio/webm';
      } else {
        mimeType = ''; // browser default
      }
    }

    const options = mimeType ? { mimeType } : {};
    this.mediaRecorder = new MediaRecorder(this.mediaStream, options);

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        this.audioChunks.push(e.data);
      }
    };

    this.mediaRecorder.start(1000); // 1s slice
    this.isRecording = true;
    this.isPaused = false;

    // Setup Visualizer
    if (canvasElement) {
      this.setupVisualizer(canvasElement);
    }
  }

  setupVisualizer(canvas) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.audioContext = new AudioCtx();
    const source = this.audioContext.createMediaStreamSource(this.mediaStream);
    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = 64;

    source.connect(this.analyser);

    const bufferLength = this.analyser.frequencyBinCount;
    this.dataArray = new Uint8Array(bufferLength);

    const ctx = canvas.getContext('2d');
    const draw = () => {
      if (!this.isRecording) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      this.animFrameId = requestAnimationFrame(draw);

      if (this.isPaused) {
        // Flat line when paused
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#9ca3af';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, canvas.height / 2);
        ctx.lineTo(canvas.width, canvas.height / 2);
        ctx.stroke();
        return;
      }

      this.analyser.getByteFrequencyData(this.dataArray);

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const barWidth = (canvas.width / bufferLength) * 1.5;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        const barHeight = (this.dataArray[i] / 255) * canvas.height * 0.85 + 2;

        const isDark = document.documentElement.classList.contains('dark');
        ctx.fillStyle = isDark
          ? `rgb(${99 + i * 4}, ${102 + i * 2}, 241)`
          : `rgb(${79 + i * 3}, ${70 + i * 2}, 229)`;

        // Draw centered bars
        const y = (canvas.height - barHeight) / 2;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth - 2, barHeight, 2);
        ctx.fill();

        x += barWidth + 1;
      }
    };

    draw();
  }

  pauseRecording() {
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      this.mediaRecorder.pause();
      this.isPaused = true;
    }
  }

  resumeRecording() {
    if (this.mediaRecorder && this.mediaRecorder.state === 'paused') {
      this.mediaRecorder.resume();
      this.isPaused = false;
    }
  }

  async stopRecording() {
    return new Promise((resolve) => {
      if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
        this.cleanup();
        resolve(null);
        return;
      }

      this.mediaRecorder.onstop = () => {
        const mimeType = this.mediaRecorder.mimeType || 'audio/webm';
        this.audioBlob = new Blob(this.audioChunks, { type: mimeType });
        this.cleanup();
        resolve(this.audioBlob);
      };

      this.mediaRecorder.stop();
    });
  }

  cleanup() {
    this.isRecording = false;
    this.isPaused = false;

    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }

    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close().catch(console.warn);
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }

    this.releaseWakeLock();
  }
}

window.AudioManager = new AudioManager();
