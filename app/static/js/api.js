// API Client for Meeting Agent

const API = {
  baseUrl: '',

  async request(endpoint, options = {}) {
    const url = `${this.baseUrl}${endpoint}`;
    try {
      const response = await fetch(url, {
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {})
        },
        ...options
      });
      if (!response.ok) {
        let errDetail = 'Request failed';
        try {
          const errData = await response.json();
          errDetail = errData.detail || errData.message || JSON.stringify(errData);
        } catch (_) {
          errDetail = await response.text();
        }
        throw new Error(errDetail);
      }
      return await response.json();
    } catch (err) {
      console.error(`API Error [${endpoint}]:`, err);
      throw err;
    }
  },

  async getNetworkInfo() {
    return this.request('/api/system/network-info');
  },

  async getConfig() {
    return this.request('/api/config');
  },

  async updateConfig(configData) {
    return this.request('/api/config', {
      method: 'POST',
      body: JSON.stringify(configData)
    });
  },

  async listSessions() {
    return this.request('/api/sessions');
  },

  async getSession(id) {
    return this.request(`/api/sessions/${id}`);
  },

  async saveSession(session) {
    return this.request('/api/sessions/save', {
      method: 'POST',
      body: JSON.stringify(session)
    });
  },

  async deleteSession(id) {
    return this.request(`/api/sessions/${id}`, {
      method: 'DELETE'
    });
  },

  async uploadAudio(sessionId, audioBlob) {
    const formData = new FormData();
    formData.append('file', audioBlob, 'recording.webm');
    const res = await fetch(`/api/sessions/${sessionId}/audio`, {
      method: 'POST',
      body: formData
    });
    if (!res.ok) throw new Error('音檔上傳失敗');
    return await res.json();
  },

  async generateSummary(sessionId, transcriptText, outputLanguage = 'zh-TW', isLive = false) {
    return this.request('/api/summarize', {
      method: 'POST',
      body: JSON.stringify({
        session_id: sessionId,
        transcript_text: transcriptText,
        output_language: outputLanguage,
        is_live: isLive
      })
    });
  },

  async generateQA(sessionId, transcriptText, outputLanguage = 'zh-TW', sourceLanguage = 'zh-TW') {
    return this.request('/api/qa', {
      method: 'POST',
      body: JSON.stringify({
        session_id: sessionId,
        transcript_text: transcriptText,
        output_language: outputLanguage,
        source_language: sourceLanguage
      })
    });
  },

  async chatWithMeeting(sessionId, query, transcriptText, history = [], outputLanguage = 'zh-TW') {
    return this.request('/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        session_id: sessionId,
        query: query,
        transcript_text: transcriptText,
        history: history,
        output_language: outputLanguage
      })
    });
  }
};
