// Main Application Logic for Meeting Agent

document.addEventListener('DOMContentLoaded', () => {
  App.init();
});

const App = {
  state: {
    recordingState: 'idle', // 'idle' | 'recording' | 'paused'
    timerSeconds: 0,
    timerInterval: null,
    activeTab: 'transcript',
    autoScroll: true,
    currentSession: null,
    config: {
      speech_language: 'zh-TW',
      output_language: 'zh-TW',
      default_provider: 'gemini'
    }
  },

  dom: {},

  async init() {
    this.cacheDom();
    this.bindEvents();
    await this.loadConfig();
    await this.loadNetworkInfo();
    this.initSpeech();
    this.createNewSession();
    this.loadPastSessionsList();
  },

  cacheDom() {
    this.dom = {
      // Top status
      recordingStatusBadge: document.getElementById('recording-status-badge'),
      timerDisplay: document.getElementById('timer-display'),
      meetingTitle: document.getElementById('meeting-title'),
      
      // Control Bar
      recordBtn: document.getElementById('record-btn'),
      recordBtnLabel: document.getElementById('record-btn-label'),
      pauseBtn: document.getElementById('pause-btn'),
      stopBtn: document.getElementById('stop-btn'),
      visualizerCanvas: document.getElementById('visualizer'),
      
      // Selectors
      sourceLangSelect: document.getElementById('source-lang-select'),
      outputLangSelect: document.getElementById('output-lang-select'),
      
      // Tabs
      tabBtns: document.querySelectorAll('.tab-btn'),
      tabPanes: document.querySelectorAll('.tab-pane'),
      
      // Transcript Pane
      transcriptList: document.getElementById('transcript-list'),
      interimBubble: document.getElementById('interim-bubble'),
      interimText: document.getElementById('interim-text'),
      autoScrollToggle: document.getElementById('autoscroll-toggle'),
      clearTranscriptBtn: document.getElementById('clear-transcript-btn'),
      
      // Live Summary Pane
      liveSummaryContent: document.getElementById('live-summary-content'),
      refreshLiveSummaryBtn: document.getElementById('refresh-live-summary-btn'),
      
      // Final Summary Pane
      finalSummaryContent: document.getElementById('final-summary-content'),
      generateFinalSummaryBtn: document.getElementById('generate-final-summary-btn'),
      
      // QA Pane
      qaList: document.getElementById('qa-list'),
      generateQABtn: document.getElementById('generate-qa-btn'),
      
      // Chat Pane
      chatMessages: document.getElementById('chat-messages'),
      chatInput: document.getElementById('chat-input'),
      sendChatBtn: document.getElementById('send-chat-btn'),
      
      // Audio playback
      audioPlayerContainer: document.getElementById('audio-player-container'),
      audioPlayer: document.getElementById('audio-player'),
      downloadAudioBtn: document.getElementById('download-audio-btn'),
      
      // Modals & Drawers
      settingsModal: document.getElementById('settings-modal'),
      openSettingsBtn: document.getElementById('open-settings-btn'),
      closeSettingsBtn: document.getElementById('close-settings-btn'),
      saveSettingsBtn: document.getElementById('save-settings-btn'),
      
      historyDrawer: document.getElementById('history-drawer'),
      historyBackdrop: document.getElementById('history-backdrop'),
      openHistoryBtn: document.getElementById('open-history-btn'),
      closeHistoryBtn: document.getElementById('close-history-btn'),
      historyList: document.getElementById('history-list'),
      newMeetingBtn: document.getElementById('new-meeting-btn'),
      
      // Settings form fields
      providerSelect: document.getElementById('setting-provider'),
      geminiKeyInput: document.getElementById('setting-gemini-key'),
      openaiKeyInput: document.getElementById('setting-openai-key'),
      groqKeyInput: document.getElementById('setting-groq-key'),
      networkUrlDisplay: document.getElementById('network-url-display'),
      
      // Export
      exportMenuBtn: document.getElementById('export-menu-btn'),
      exportDropdown: document.getElementById('export-dropdown'),
      exportMarkdownBtn: document.getElementById('export-markdown-btn'),
      exportTxtBtn: document.getElementById('export-txt-btn'),
      exportJsonBtn: document.getElementById('export-json-btn')
    };
  },

  bindEvents() {
    // Record Controls
    this.dom.recordBtn.addEventListener('click', () => this.handleRecordClick());
    this.dom.pauseBtn.addEventListener('click', () => this.handlePauseClick());
    this.dom.stopBtn.addEventListener('click', () => this.handleStopClick());

    // Language Selects
    this.dom.sourceLangSelect.addEventListener('change', (e) => {
      this.state.config.speech_language = e.target.value;
      if (this.state.currentSession) {
        this.state.currentSession.source_language = e.target.value;
      }
      window.SpeechManager.setLanguage(e.target.value);
    });

    this.dom.outputLangSelect.addEventListener('change', (e) => {
      this.state.config.output_language = e.target.value;
      if (this.state.currentSession) {
        this.state.currentSession.output_language = e.target.value;
      }
    });

    // Meeting Title editing
    this.dom.meetingTitle.addEventListener('blur', () => {
      if (this.state.currentSession) {
        this.state.currentSession.title = this.dom.meetingTitle.value.trim() || '未命名會議紀錄';
        this.saveCurrentSession();
      }
    });

    // Tab switching
    this.dom.tabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        this.switchTab(tab);
      });
    });

    // Transcript Controls
    this.dom.autoScrollToggle.addEventListener('change', (e) => {
      this.state.autoScroll = e.target.checked;
    });

    this.dom.clearTranscriptBtn.addEventListener('click', () => {
      if (confirm('確定要清空當前逐字稿內容嗎？')) {
        this.state.currentSession.transcripts = [];
        this.dom.transcriptList.innerHTML = '';
        this.saveCurrentSession();
      }
    });

    // Summary & QA actions
    this.dom.refreshLiveSummaryBtn.addEventListener('click', () => this.triggerLiveSummary());
    this.dom.generateFinalSummaryBtn.addEventListener('click', () => this.triggerFinalSummary());
    this.dom.generateQABtn.addEventListener('click', () => this.triggerQA());

    // Chat
    this.dom.sendChatBtn.addEventListener('click', () => this.handleSendChat());
    this.dom.chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.handleSendChat();
      }
    });

    // Modals & Drawer
    this.dom.openSettingsBtn.addEventListener('click', () => this.openSettings());
    this.dom.closeSettingsBtn.addEventListener('click', () => this.closeSettings());
    this.dom.saveSettingsBtn.addEventListener('click', () => this.saveSettings());

    this.dom.openHistoryBtn.addEventListener('click', () => this.openHistory());
    this.dom.closeHistoryBtn.addEventListener('click', () => this.closeHistory());
    this.dom.historyBackdrop.addEventListener('click', () => this.closeHistory());
    this.dom.newMeetingBtn.addEventListener('click', () => {
      if (this.state.recordingState !== 'idle') {
        alert('請先停止目前的錄音。');
        return;
      }
      this.createNewSession();
      this.closeHistory();
    });

    // Export Dropdown
    this.dom.exportMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dom.exportDropdown.classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!this.dom.exportDropdown.contains(e.target) && e.target !== this.dom.exportMenuBtn) {
        this.dom.exportDropdown.classList.add('hidden');
      }
    });

    this.dom.exportMarkdownBtn.addEventListener('click', () => this.exportAsMarkdown());
    this.dom.exportTxtBtn.addEventListener('click', () => this.exportAsTxt());
    this.dom.exportJsonBtn.addEventListener('click', () => this.exportAsJson());
  },

  async loadConfig() {
    try {
      const cfg = await API.getConfig();
      this.state.config = { ...this.state.config, ...cfg };
      this.dom.sourceLangSelect.value = cfg.speech_language || 'zh-TW';
      this.dom.outputLangSelect.value = cfg.output_language || 'zh-TW';
      this.dom.providerSelect.value = cfg.default_provider || 'gemini';

      if (cfg.has_gemini_key) {
        this.dom.geminiKeyInput.placeholder = `已設定 (${cfg.masked_gemini_key})`;
      }
      if (cfg.has_openai_key) {
        this.dom.openaiKeyInput.placeholder = `已設定 (${cfg.masked_openai_key})`;
      }
      if (cfg.has_groq_key) {
        this.dom.groqKeyInput.placeholder = `已設定 (${cfg.masked_groq_key})`;
      }
    } catch (err) {
      console.warn('Failed to load server config:', err);
    }
  },

  async loadNetworkInfo() {
    try {
      const net = await API.getNetworkInfo();
      if (this.dom.networkUrlDisplay) {
        this.dom.networkUrlDisplay.innerHTML = `
          手機連線網址（同一 Wi-Fi 下）：<br>
          <a href="${net.http_url}" target="_blank" class="text-indigo-600 dark:text-indigo-400 font-mono underline">${net.http_url}</a>
        `;
      }
    } catch (_) {}
  },

  initSpeech() {
    window.SpeechManager.init(this.state.config.speech_language);

    window.SpeechManager.onInterimResult = (text) => {
      if (!text.trim()) {
        this.dom.interimBubble.classList.add('hidden');
        return;
      }
      this.dom.interimBubble.classList.remove('hidden');
      this.dom.interimText.textContent = text;
      if (this.state.autoScroll) {
        this.scrollToBottom();
      }
    };

    window.SpeechManager.onFinalResult = (text) => {
      this.dom.interimBubble.classList.add('hidden');
      this.dom.interimText.textContent = '';
      if (!text.trim()) return;

      const timestamp = this.formatTime(this.state.timerSeconds);
      const segment = {
        timestamp: timestamp,
        speaker: '講者',
        text: text,
        is_final: true
      };

      this.addTranscriptSegment(segment);
    };

    window.SpeechManager.onError = (msg) => {
      this.showToast(msg, 'error');
    };
  },

  createNewSession() {
    const now = new Date();
    const dateStr = now.toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\//g, '-');
    const timeStr = now.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
    const defaultTitle = `${dateStr} ${timeStr} 會議紀錄`;

    const sessionId = `meeting_${Date.now()}`;
    this.state.currentSession = {
      id: sessionId,
      title: defaultTitle,
      created_at: now.toISOString(),
      duration_seconds: 0,
      source_language: this.state.config.speech_language || 'zh-TW',
      output_language: this.state.config.output_language || 'zh-TW',
      transcripts: [],
      live_summary: '',
      final_summary: '',
      qa_suggestions: [],
      chat_history: [],
      audio_filename: null
    };

    this.state.timerSeconds = 0;
    this.dom.timerDisplay.textContent = '00:00:00';
    this.dom.meetingTitle.value = defaultTitle;
    this.dom.transcriptList.innerHTML = `
      <div id="empty-transcript-placeholder" class="py-12 text-center text-gray-400">
        <svg class="w-12 h-12 mx-auto mb-3 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 100-6 3 3 0 000 6z" />
        </svg>
        <p class="text-base font-medium">尚未開始收音</p>
        <p class="text-xs text-gray-400 mt-1">點擊上方「開始錄音」即可即時轉錄講者發言</p>
      </div>
    `;
    this.dom.liveSummaryContent.innerHTML = '<p class="text-gray-400 italic">會議進行中時，點擊上方按鈕即可獲取當前即時進度摘要。</p>';
    this.dom.finalSummaryContent.innerHTML = '<p class="text-gray-400 italic">會議結束後，點擊下方「生成會議終結報告」可產出結構化重點、論點與行動項目。</p>';
    this.dom.qaList.innerHTML = '<p class="text-gray-400 italic">會議進行或結束後，點擊「生成發問建議」AI 將自動分析逐字稿，提供可直接向講者提問的深度問題。</p>';
    this.dom.chatMessages.innerHTML = `
      <div class="text-center text-gray-400 text-xs py-4">
        您可以向 AI 秘書詢問會議中提到的任何細節，例如「剛剛第三點講者提到什麼？」或「請幫我草擬提問給講者的發言詞」。
      </div>
    `;
    this.dom.audioPlayerContainer.classList.add('hidden');

    this.switchTab('transcript');
  },

  async handleRecordClick() {
    if (this.state.recordingState === 'idle') {
      try {
        await window.AudioManager.startRecording(this.dom.visualizerCanvas);
        window.SpeechManager.start();
        this.startTimer();
        this.setRecordingState('recording');
        this.showToast('🎙️ 開始收音中...', 'info');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    } else if (this.state.recordingState === 'recording') {
      // Pause
      this.handlePauseClick();
    } else if (this.state.recordingState === 'paused') {
      // Resume
      this.handleResumeClick();
    }
  },

  handlePauseClick() {
    window.AudioManager.pauseRecording();
    window.SpeechManager.pause();
    this.stopTimer();
    this.setRecordingState('paused');
    this.showToast('⏸️ 錄音已暫停', 'info');
  },

  handleResumeClick() {
    window.AudioManager.resumeRecording();
    window.SpeechManager.resume();
    this.startTimer();
    this.setRecordingState('recording');
    this.showToast('🎙️ 繼續收音中...', 'info');
  },

  async handleStopClick() {
    if (this.state.recordingState === 'idle') return;

    const confirmStop = confirm('確定要結束本次會議錄音嗎？將會為您保存音檔並準備生成重點摘要與發問建議。');
    if (!confirmStop) return;

    this.stopTimer();
    window.SpeechManager.stop();
    const audioBlob = await window.AudioManager.stopRecording();
    this.setRecordingState('idle');

    this.showToast('⏹️ 會議已結束，正在保存...', 'success');

    // Save session state
    this.state.currentSession.duration_seconds = this.state.timerSeconds;
    await this.saveCurrentSession();

    // Upload audio file if available
    if (audioBlob && audioBlob.size > 0) {
      try {
        this.showToast('正在上傳會議音檔備份...', 'info');
        const uploadRes = await API.uploadAudio(this.state.currentSession.id, audioBlob);
        this.state.currentSession.audio_filename = uploadRes.filename;
        this.showAudioPlayer(audioBlob);
      } catch (err) {
        console.warn('Audio upload warning:', err);
      }
    }

    // Auto trigger final summary & QA if we have transcript content
    if (this.state.currentSession.transcripts.length > 0) {
      this.switchTab('final_summary');
      this.triggerFinalSummary();
      this.triggerQA();
    }
  },

  setRecordingState(state) {
    this.state.recordingState = state;

    if (state === 'recording') {
      this.dom.recordingStatusBadge.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300';
      this.dom.recordingStatusBadge.innerHTML = '<span class="w-2 h-2 rounded-full bg-red-600 animate-ping"></span> 錄音中';
      this.dom.recordBtn.className = 'w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center bg-red-600 hover:bg-red-700 text-white shadow-lg transition-transform record-btn-active';
      this.dom.recordBtnLabel.textContent = '暫停';
      this.dom.pauseBtn.classList.remove('hidden');
      this.dom.stopBtn.classList.remove('hidden');
    } else if (state === 'paused') {
      this.dom.recordingStatusBadge.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300';
      this.dom.recordingStatusBadge.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-500"></span> 暫停中';
      this.dom.recordBtn.className = 'w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center bg-amber-500 hover:bg-amber-600 text-white shadow-lg transition-transform';
      this.dom.recordBtnLabel.textContent = '繼續';
      this.dom.pauseBtn.classList.add('hidden');
      this.dom.stopBtn.classList.remove('hidden');
    } else {
      // idle
      this.dom.recordingStatusBadge.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300';
      this.dom.recordingStatusBadge.innerHTML = '<span class="w-2 h-2 rounded-full bg-gray-400"></span> 待機中';
      this.dom.recordBtn.className = 'w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg transition-transform';
      this.dom.recordBtnLabel.textContent = '開始錄音';
      this.dom.pauseBtn.classList.add('hidden');
      this.dom.stopBtn.classList.add('hidden');
    }
  },

  startTimer() {
    if (this.state.timerInterval) clearInterval(this.state.timerInterval);
    this.state.timerInterval = setInterval(() => {
      this.state.timerSeconds++;
      this.dom.timerDisplay.textContent = this.formatTime(this.state.timerSeconds);
    }, 1000);
  },

  stopTimer() {
    if (this.state.timerInterval) {
      clearInterval(this.state.timerInterval);
      this.state.timerInterval = null;
    }
  },

  formatTime(totalSec) {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return [
      hrs.toString().padStart(2, '0'),
      mins.toString().padStart(2, '0'),
      secs.toString().padStart(2, '0')
    ].join(':');
  },

  addTranscriptSegment(segment) {
    const placeholder = document.getElementById('empty-transcript-placeholder');
    if (placeholder) placeholder.remove();

    this.state.currentSession.transcripts.push(segment);

    const segmentEl = document.createElement('div');
    segmentEl.className = 'transcript-bubble p-3 rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800 shadow-sm flex flex-col gap-1 transition-all';
    segmentEl.innerHTML = `
      <div class="flex items-center justify-between text-xs text-gray-400">
        <span class="font-medium text-indigo-600 dark:text-indigo-400">${this.escapeHtml(segment.speaker)}</span>
        <span class="font-mono">${segment.timestamp}</span>
      </div>
      <p class="text-sm text-gray-800 dark:text-gray-200 leading-relaxed">${this.escapeHtml(segment.text)}</p>
    `;

    this.dom.transcriptList.appendChild(segmentEl);

    if (this.state.autoScroll) {
      this.scrollToBottom();
    }

    // Auto save every 5 segments
    if (this.state.currentSession.transcripts.length % 5 === 0) {
      this.saveCurrentSession();
    }
  },

  scrollToBottom() {
    const container = document.getElementById('transcript-container');
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  },

  switchTab(tabName) {
    this.state.activeTab = tabName;

    this.dom.tabBtns.forEach(btn => {
      const isTarget = btn.dataset.tab === tabName;
      if (isTarget) {
        btn.classList.add('border-indigo-600', 'text-indigo-600', 'dark:border-indigo-400', 'dark:text-indigo-400', 'font-semibold');
        btn.classList.remove('border-transparent', 'text-gray-500', 'dark:text-gray-400');
      } else {
        btn.classList.remove('border-indigo-600', 'text-indigo-600', 'dark:border-indigo-400', 'dark:text-indigo-400', 'font-semibold');
        btn.classList.add('border-transparent', 'text-gray-500', 'dark:text-gray-400');
      }
    });

    this.dom.tabPanes.forEach(pane => {
      if (pane.id === `tab-${tabName}`) {
        pane.classList.remove('hidden');
      } else {
        pane.classList.add('hidden');
      }
    });
  },

  async triggerLiveSummary() {
    const text = this.getFullTranscriptText();
    if (!text.trim()) {
      this.showToast('目前尚無足夠逐字稿可供摘要。', 'warning');
      return;
    }

    this.dom.liveSummaryContent.innerHTML = `
      <div class="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-sm py-4">
        <svg class="animate-spin h-5 w-5" viewBox="0 0 24 24" fill="none">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        <span>AI 正在快速整理即時重點中...</span>
      </div>
    `;

    try {
      const res = await API.generateSummary(
        this.state.currentSession.id,
        text,
        this.state.config.output_language,
        true
      );
      this.state.currentSession.live_summary = res.summary;
      this.renderMarkdown(this.dom.liveSummaryContent, res.summary);
      this.showToast('⚡ 即時摘要已更新！', 'success');
      this.saveCurrentSession();
    } catch (err) {
      this.dom.liveSummaryContent.innerHTML = `<p class="text-red-500 text-sm">摘要生成失敗：${err.message}</p>`;
    }
  },

  async triggerFinalSummary() {
    const text = this.getFullTranscriptText();
    if (!text.trim()) {
      this.showToast('目前尚無足夠逐字稿可供生成總結。', 'warning');
      return;
    }

    this.dom.finalSummaryContent.innerHTML = `
      <div class="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-sm py-8 justify-center">
        <svg class="animate-spin h-6 w-6" viewBox="0 0 24 24" fill="none">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        <span>正在深入剖析會議內容，生成全面終結報告...</span>
      </div>
    `;

    try {
      const res = await API.generateSummary(
        this.state.currentSession.id,
        text,
        this.state.config.output_language,
        false
      );
      this.state.currentSession.final_summary = res.summary;
      this.renderMarkdown(this.dom.finalSummaryContent, res.summary);
      this.showToast('📋 會議總結報告已產出！', 'success');
      this.saveCurrentSession();
    } catch (err) {
      this.dom.finalSummaryContent.innerHTML = `<p class="text-red-500 text-sm">報告生成失敗：${err.message}</p>`;
    }
  },

  async triggerQA() {
    const text = this.getFullTranscriptText();
    if (!text.trim()) {
      this.showToast('目前尚無足夠逐字稿可供提問發想。', 'warning');
      return;
    }

    this.dom.qaList.innerHTML = `
      <div class="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-sm py-8 justify-center">
        <svg class="animate-spin h-6 w-6" viewBox="0 0 24 24" fill="none">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        <span>AI 正在從講者論點中挖掘深度問題與腦力激盪點子...</span>
      </div>
    `;

    try {
      const res = await API.generateQA(
        this.state.currentSession.id,
        text,
        this.state.config.output_language,
        this.state.config.speech_language
      );
      this.state.currentSession.qa_suggestions = res.questions;
      this.renderQACards(res.questions);
      this.showToast('💡 講者提問與腦力激盪題目已產生！', 'success');
      this.saveCurrentSession();
    } catch (err) {
      this.dom.qaList.innerHTML = `<p class="text-red-500 text-sm">題目生成失敗：${err.message}</p>`;
    }
  },

  renderQACards(questions) {
    if (!questions || questions.length === 0) {
      this.dom.qaList.innerHTML = '<p class="text-gray-400 text-sm">未能產出提問題目，請稍後重試。</p>';
      return;
    }

    this.dom.qaList.innerHTML = '';
    questions.forEach((q, idx) => {
      const card = document.createElement('div');
      card.className = 'p-4 rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800 shadow-sm flex flex-col gap-3 transition-all hover:border-indigo-200 dark:hover:border-indigo-800';

      const categoryBadge = this.getCategoryBadge(q.category);
      const targetLangSection = q.target_lang_question && q.target_lang_question !== q.question ? `
        <div class="p-2.5 rounded-lg bg-gray-50 dark:bg-gray-700/50 border border-gray-100 dark:border-gray-700 text-xs">
          <div class="text-gray-400 mb-1 flex items-center gap-1">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" /></svg>
            講者語言提問（可直接念出或貼至聊天室）：
          </div>
          <p class="font-medium text-gray-700 dark:text-gray-300">${this.escapeHtml(q.target_lang_question)}</p>
        </div>
      ` : '';

      const contextSection = q.context ? `
        <p class="text-xs text-gray-500 dark:text-gray-400 italic">💡 背景：${this.escapeHtml(q.context)}</p>
      ` : '';

      card.innerHTML = `
        <div class="flex items-center justify-between">
          ${categoryBadge}
          <button class="copy-q-btn text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 font-medium inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 transition-colors" data-idx="${idx}">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
            複製提問
          </button>
        </div>
        <p class="text-sm font-medium text-gray-800 dark:text-gray-200 leading-snug">${this.escapeHtml(q.question)}</p>
        ${targetLangSection}
        ${contextSection}
      `;

      card.querySelector('.copy-q-btn').addEventListener('click', () => {
        const textToCopy = q.target_lang_question || q.question;
        navigator.clipboard.writeText(textToCopy);
        this.showToast('✅ 已複製問題，可直接發問！', 'success');
      });

      this.dom.qaList.appendChild(card);
    });
  },

  getCategoryBadge(category) {
    let colorClass = 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300';
    if (category.includes('批判') || category.includes('挑戰') || category.includes('邊界')) {
      colorClass = 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300';
    } else if (category.includes('未來') || category.includes('應用') || category.includes('激盪')) {
      colorClass = 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300';
    }
    return `<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold ${colorClass}">${this.escapeHtml(category)}</span>`;
  },

  async handleSendChat() {
    const query = this.dom.chatInput.value.trim();
    if (!query) return;

    this.dom.chatInput.value = '';

    // Append user message
    this.appendChatMessage('user', query);

    const transcriptText = this.getFullTranscriptText();
    const history = this.state.currentSession.chat_history.map(m => ({ role: m.role, content: m.content }));

    // Placeholder bot message
    const botMsgEl = this.appendChatMessage('assistant', '思考中...');

    try {
      const res = await API.chatWithMeeting(
        this.state.currentSession.id,
        query,
        transcriptText,
        history,
        this.state.config.output_language
      );
      botMsgEl.querySelector('.chat-content').innerHTML = this.renderMarkdownSimple(res.answer);
      this.state.currentSession.chat_history.push({
        role: 'user',
        content: query,
        timestamp: new Date().toLocaleTimeString()
      });
      this.state.currentSession.chat_history.push({
        role: 'assistant',
        content: res.answer,
        timestamp: new Date().toLocaleTimeString()
      });
      this.saveCurrentSession();
    } catch (err) {
      botMsgEl.querySelector('.chat-content').textContent = `回答失敗：${err.message}`;
    }
  },

  appendChatMessage(role, content) {
    const msgEl = document.createElement('div');
    const isUser = role === 'user';
    msgEl.className = `flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-1 text-sm`;

    const bubbleClass = isUser
      ? 'bg-indigo-600 text-white rounded-2xl rounded-tr-sm px-4 py-2.5 max-w-[85%]'
      : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 rounded-2xl rounded-tl-sm px-4 py-2.5 max-w-[85%] border border-gray-200 dark:border-gray-700';

    msgEl.innerHTML = `
      <span class="text-xs text-gray-400 px-1">${isUser ? '您' : 'AI 秘書'}</span>
      <div class="${bubbleClass}">
        <div class="chat-content leading-relaxed">${this.escapeHtml(content)}</div>
      </div>
    `;

    this.dom.chatMessages.appendChild(msgEl);
    this.dom.chatMessages.scrollTop = this.dom.chatMessages.scrollHeight;
    return msgEl;
  },

  getFullTranscriptText() {
    if (!this.state.currentSession || !this.state.currentSession.transcripts) return '';
    return this.state.currentSession.transcripts
      .map(t => `[${t.timestamp}] ${t.speaker}: ${t.text}`)
      .join('\n');
  },

  async saveCurrentSession() {
    if (!this.state.currentSession) return;
    try {
      await API.saveSession(this.state.currentSession);
    } catch (err) {
      console.warn('Session save warning:', err);
    }
  },

  showAudioPlayer(blob) {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    this.dom.audioPlayer.src = url;
    this.dom.audioPlayerContainer.classList.remove('hidden');

    this.dom.downloadAudioBtn.onclick = () => {
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.state.currentSession.title || 'recording'}.webm`;
      a.click();
    };
  },

  // Export functions
  exportAsMarkdown() {
    const s = this.state.currentSession;
    let md = `# ${s.title}\n\n`;
    md += `- **時間**: ${s.created_at}\n`;
    md += `- **時長**: ${this.formatTime(s.duration_seconds)}\n`;
    md += `- **語系**: ${s.source_language} ➔ ${s.output_language}\n\n`;

    if (s.final_summary) {
      md += `## 📋 會議重點報告\n\n${s.final_summary}\n\n`;
    }

    if (s.qa_suggestions && s.qa_suggestions.length > 0) {
      md += `## 💡 講者提問與腦力激盪\n\n`;
      s.qa_suggestions.forEach(q => {
        md += `### [${q.category}] ${q.question}\n`;
        if (q.target_lang_question) md += `- **講者語言版本**: ${q.target_lang_question}\n`;
        if (q.context) md += `- **延伸背景**: ${q.context}\n`;
        md += '\n';
      });
    }

    md += `## 📝 即時逐字稿全文\n\n`;
    s.transcripts.forEach(t => {
      md += `**[${t.timestamp}] ${t.speaker}**: ${t.text}\n\n`;
    });

    this.downloadFile(`${s.title}.md`, md, 'text/markdown');
  },

  exportAsTxt() {
    const s = this.state.currentSession;
    let txt = `${s.title}\n${'='.repeat(40)}\n\n`;
    s.transcripts.forEach(t => {
      txt += `[${t.timestamp}] ${t.speaker}: ${t.text}\n`;
    });
    this.downloadFile(`${s.title}_transcript.txt`, txt, 'text/plain');
  },

  exportAsJson() {
    const s = this.state.currentSession;
    const jsonStr = JSON.stringify(s, null, 2);
    this.downloadFile(`${s.title}.json`, jsonStr, 'application/json');
  },

  downloadFile(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  },

  // Past sessions
  async loadPastSessionsList() {
    try {
      const list = await API.listSessions();
      if (!list || list.length === 0) {
        this.dom.historyList.innerHTML = '<p class="text-xs text-gray-400 text-center py-6">尚無歷史會議紀錄</p>';
        return;
      }

      this.dom.historyList.innerHTML = '';
      list.forEach(item => {
        const row = document.createElement('div');
        row.className = 'p-3 rounded-lg border border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/60 hover:bg-indigo-50 dark:hover:bg-gray-700/50 cursor-pointer transition-colors flex items-center justify-between';
        
        const dateFormatted = new Date(item.created_at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        
        row.innerHTML = `
          <div class="flex-1 min-w-0 pr-2">
            <h4 class="text-sm font-semibold text-gray-800 dark:text-gray-200 truncate">${this.escapeHtml(item.title)}</h4>
            <div class="flex items-center gap-2 text-xs text-gray-400 mt-1">
              <span>${dateFormatted}</span>
              <span>•</span>
              <span>${item.segments_count} 段對話</span>
              <span>•</span>
              <span>${this.formatTime(item.duration_seconds)}</span>
            </div>
          </div>
          <button class="delete-sess-btn text-gray-400 hover:text-red-500 p-1.5 rounded transition-colors" data-id="${item.id}" title="刪除">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
          </button>
        `;

        row.addEventListener('click', (e) => {
          if (e.target.closest('.delete-sess-btn')) return;
          this.loadSession(item.id);
        });

        row.querySelector('.delete-sess-btn').addEventListener('click', async (e) => {
          e.stopPropagation();
          if (confirm(`確定要刪除「${item.title}」嗎？`)) {
            await API.deleteSession(item.id);
            this.loadPastSessionsList();
          }
        });

        this.dom.historyList.appendChild(row);
      });
    } catch (err) {
      console.warn('Failed to load past sessions:', err);
    }
  },

  async loadSession(sessionId) {
    try {
      const sess = await API.getSession(sessionId);
      if (!sess) return;

      this.state.currentSession = sess;
      this.state.timerSeconds = sess.duration_seconds || 0;
      this.dom.timerDisplay.textContent = this.formatTime(this.state.timerSeconds);
      this.dom.meetingTitle.value = sess.title;
      this.dom.sourceLangSelect.value = sess.source_language || 'zh-TW';
      this.dom.outputLangSelect.value = sess.output_language || 'zh-TW';

      // Transcripts
      this.dom.transcriptList.innerHTML = '';
      if (sess.transcripts && sess.transcripts.length > 0) {
        sess.transcripts.forEach(t => {
          const segmentEl = document.createElement('div');
          segmentEl.className = 'transcript-bubble p-3 rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800 shadow-sm flex flex-col gap-1 transition-all';
          segmentEl.innerHTML = `
            <div class="flex items-center justify-between text-xs text-gray-400">
              <span class="font-medium text-indigo-600 dark:text-indigo-400">${this.escapeHtml(t.speaker)}</span>
              <span class="font-mono">${t.timestamp}</span>
            </div>
            <p class="text-sm text-gray-800 dark:text-gray-200 leading-relaxed">${this.escapeHtml(t.text)}</p>
          `;
          this.dom.transcriptList.appendChild(segmentEl);
        });
      }

      // Live Summary
      if (sess.live_summary) {
        this.renderMarkdown(this.dom.liveSummaryContent, sess.live_summary);
      }

      // Final Summary
      if (sess.final_summary) {
        this.renderMarkdown(this.dom.finalSummaryContent, sess.final_summary);
      }

      // QA
      if (sess.qa_suggestions && sess.qa_suggestions.length > 0) {
        this.renderQACards(sess.qa_suggestions);
      }

      // Audio file
      if (sess.audio_filename) {
        this.dom.audioPlayer.src = `/api/sessions/${sess.id}/audio`;
        this.dom.audioPlayerContainer.classList.remove('hidden');
      } else {
        this.dom.audioPlayerContainer.classList.add('hidden');
      }

      this.closeHistory();
      this.showToast(`已載入「${sess.title}」`, 'info');
    } catch (err) {
      this.showToast(`載入失敗：${err.message}`, 'error');
    }
  },

  openSettings() {
    this.dom.settingsModal.classList.remove('hidden');
  },

  closeSettings() {
    this.dom.settingsModal.classList.add('hidden');
  },

  async saveSettings() {
    const updateData = {
      default_provider: this.dom.providerSelect.value,
      gemini_api_key: this.dom.geminiKeyInput.value.trim() || undefined,
      openai_api_key: this.dom.openaiKeyInput.value.trim() || undefined,
      groq_api_key: this.dom.groqKeyInput.value.trim() || undefined
    };

    try {
      await API.updateConfig(updateData);
      this.showToast('設定已成功儲存！', 'success');
      this.closeSettings();
      await this.loadConfig();
    } catch (err) {
      this.showToast(`儲存失敗：${err.message}`, 'error');
    }
  },

  openHistory() {
    this.loadPastSessionsList();
    this.dom.historyDrawer.classList.remove('translate-x-full');
    this.dom.historyBackdrop.classList.remove('hidden');
  },

  closeHistory() {
    this.dom.historyDrawer.classList.add('translate-x-full');
    this.dom.historyBackdrop.classList.add('hidden');
  },

  // Helpers
  renderMarkdown(container, markdownText) {
    if (window.marked && typeof window.marked.parse === 'function') {
      container.innerHTML = `<div class="markdown-body">${window.marked.parse(markdownText)}</div>`;
    } else {
      container.innerHTML = `<div class="markdown-body whitespace-pre-wrap font-sans text-sm">${this.escapeHtml(markdownText)}</div>`;
    }
  },

  renderMarkdownSimple(text) {
    if (window.marked && typeof window.marked.parse === 'function') {
      return window.marked.parse(text);
    }
    return this.escapeHtml(text).replace(/\n/g, '<br>');
  },

  escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  },

  showToast(message, type = 'info') {
    const toast = document.createElement('div');
    let bg = 'bg-gray-800 text-white';
    if (type === 'success') bg = 'bg-emerald-600 text-white';
    if (type === 'error') bg = 'bg-rose-600 text-white';
    if (type === 'warning') bg = 'bg-amber-500 text-white';

    toast.className = `fixed bottom-20 left-1/2 transform -translate-x-1/2 px-4 py-2 rounded-full text-xs font-medium shadow-xl z-50 transition-all duration-300 pointer-events-none ${bg}`;
    toast.textContent = message;

    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 300);
    }, 2500);
  }
};
