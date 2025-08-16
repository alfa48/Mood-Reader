// Mood Reader - Content Script with AI Sentiment Analysis

class MoodReaderAI {
  constructor() {
    this.currentMood = 'neutral';
    this.pageContent = '';
    this.analysisCache = new Map();
    this.widget = null;
    this.isEnabled = true;
    this.lastAnalysis = 0;
    this.analysisDelay = 3000; // 3 seconds delay after page load
    
    this.init();
  }

  async init() {
    // Check if user is authenticated
    const authStatus = await this.sendMessage({ type: 'GET_AUTH_STATUS' });
    if (!authStatus.isAuthenticated) {
      console.log('🎵 Mood Reader: User not authenticated with Spotify');
      return;
    }

    this.injectStyles();
    this.createWidget();
    this.setupEventListeners();
    
    // Wait a bit for page to fully load, then analyze
    setTimeout(() => this.analyzePageMood(), this.analysisDelay);
  }

  injectStyles() {
    if (document.getElementById('mood-reader-styles')) return;
    
    const style = document.createElement('style');
    style.id = 'mood-reader-styles';
    style.textContent = `
      .mr-widget {
        position: fixed !important;
        bottom: 20px !important;
        right: 20px !important;
        width: 280px !important;
        background: linear-gradient(135deg, #1db954 0%, #1ed760 100%) !important;
        border-radius: 16px !important;
        box-shadow: 0 8px 32px rgba(29, 185, 84, 0.3) !important;
        z-index: 10000 !important;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
        color: white !important;
        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
        overflow: hidden !important;
        backdrop-filter: blur(10px) !important;
      }

      .mr-widget.collapsed {
        width: 60px !important;
        height: 60px !important;
        border-radius: 50% !important;
      }

      .mr-header {
        padding: 16px !important;
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        cursor: pointer !important;
      }

      .mr-title {
        font-weight: 700 !important;
        font-size: 16px !important;
        display: flex !important;
        align-items: center !important;
        gap: 8px !important;
      }

      .mr-mood-icon {
        font-size: 20px !important;
        animation: pulse 2s infinite !important;
      }

      @keyframes pulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.1); }
      }

      .mr-collapse {
        background: none !important;
        border: none !important;
        color: rgba(255, 255, 255, 0.8) !important;
        cursor: pointer !important;
        font-size: 16px !important;
        padding: 4px !important;
        border-radius: 50% !important;
        width: 28px !important;
        height: 28px !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        transition: all 0.2s !important;
      }

      .mr-collapse:hover {
        background: rgba(255, 255, 255, 0.1) !important;
        color: white !important;
      }

      .mr-content {
        padding: 0 16px 16px 16px !important;
        transition: all 0.3s !important;
      }

      .mr-widget.collapsed .mr-content {
        display: none !important;
      }

      .mr-widget.collapsed .mr-title {
        display: none !important;
      }

      .mr-widget.collapsed .mr-collapse {
        display: none !important;
      }

      .mr-mood-info {
        background: rgba(0, 0, 0, 0.2) !important;
        border-radius: 12px !important;
        padding: 12px !important;
        margin-bottom: 12px !important;
      }

      .mr-mood-text {
        font-size: 14px !important;
        font-weight: 600 !important;
        margin-bottom: 4px !important;
      }

      .mr-mood-description {
        font-size: 12px !important;
        opacity: 0.9 !important;
      }

      .mr-track-info {
        background: rgba(0, 0, 0, 0.2) !important;
        border-radius: 12px !important;
        padding: 12px !important;
        margin-bottom: 12px !important;
        display: flex !important;
        align-items: center !important;
        gap: 10px !important;
      }

      .mr-album-art {
        width: 40px !important;
        height: 40px !important;
        border-radius: 6px !important;
        object-fit: cover !important;
      }

      .mr-track-details {
        flex: 1 !important;
        min-width: 0 !important;
      }

      .mr-track-name {
        font-size: 13px !important;
        font-weight: 600 !important;
        margin-bottom: 2px !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        white-space: nowrap !important;
      }

      .mr-artist-name {
        font-size: 11px !important;
        opacity: 0.8 !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        white-space: nowrap !important;
      }

      .mr-controls {
        display: flex !important;
        justify-content: center !important;
        gap: 12px !important;
        margin-bottom: 8px !important;
      }

      .mr-control-btn {
        background: rgba(255, 255, 255, 0.1) !important;
        border: none !important;
        border-radius: 50% !important;
        width: 36px !important;
        height: 36px !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        cursor: pointer !important;
        transition: all 0.2s !important;
        font-size: 14px !important;
        color: white !important;
      }

      .mr-control-btn:hover {
        background: rgba(255, 255, 255, 0.2) !important;
        transform: scale(1.1) !important;
      }

      .mr-control-btn.play {
        background: rgba(255, 255, 255, 0.9) !important;
        color: #1db954 !important;
      }

      .mr-status {
        text-align: center !important;
        font-size: 10px !important;
        opacity: 0.7 !important;
        padding-top: 8px !important;
        border-top: 1px solid rgba(255, 255, 255, 0.1) !important;
      }

      .mr-analyzing {
        animation: analyzing 2s infinite !important;
      }

      @keyframes analyzing {
        0%, 100% { opacity: 0.7; }
        50% { opacity: 1; }
      }

      @media (max-width: 480px) {
        .mr-widget {
          bottom: 10px !important;
          right: 10px !important;
          left: 10px !important;
          width: auto !important;
        }
      }
    `;
    
    document.head.appendChild(style);
  }

  createWidget() {
    this.widget = document.createElement('div');
    this.widget.className = 'mr-widget';
    this.widget.innerHTML = `
      <div class="mr-header">
        <div class="mr-title">
          <span class="mr-mood-icon">🎵</span>
          <span>Mood Reader</span>
        </div>
        <button class="mr-collapse">−</button>
      </div>
      <div class="mr-content">
        <div class="mr-mood-info">
          <div class="mr-mood-text">Analisando conteúdo...</div>
          <div class="mr-mood-description">A detectar o mood da página</div>
        </div>
        <div class="mr-track-info" style="display: none;">
          <img class="mr-album-art" src="" alt="Album">
          <div class="mr-track-details">
            <div class="mr-track-name">-</div>
            <div class="mr-artist-name">-</div>
          </div>
        </div>
        <div class="mr-controls">
          <button class="mr-control-btn" data-action="previous">⏮</button>
          <button class="mr-control-btn play" data-action="play">▶</button>
          <button class="mr-control-btn" data-action="next">⏭</button>
        </div>
        <div class="mr-status">Conectado ao Spotify</div>
      </div>
    `;

    document.body.appendChild(this.widget);
    this.setupWidgetEvents();
  }

  setupWidgetEvents() {
    // Collapse/expand
    const header = this.widget.querySelector('.mr-header');
    const collapseBtn = this.widget.querySelector('.mr-collapse');
    
    header.addEventListener('click', () => this.toggleWidget());
    collapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleWidget();
    });

    // Control buttons
    this.widget.querySelectorAll('.mr-control-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        this.controlPlayback(action);
      });
    });
  }

  setupEventListeners() {
    // Analyze mood when content changes
    const observer = new MutationObserver(() => {
      if (Date.now() - this.lastAnalysis > 5000) { // Minimum 5s between analyses
        this.analyzePageMood();
      }
    });

    observer.observe(document.body, { 
      childList: true, 
      subtree: true, 
      characterData: true 
    });

    // Re-analyze on scroll end (might indicate user is reading different content)
    let scrollTimeout;
    window.addEventListener('scroll', () => {
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        if (Date.now() - this.lastAnalysis > 10000) { // 10s minimum for scroll-triggered analysis
          this.analyzePageMood();
        }
      }, 2000);
    });

    // Update current track info periodically
    setInterval(() => this.updateCurrentTrack(), 10000);
  }

  toggleWidget() {
    this.widget.classList.toggle('collapsed');
    const collapseBtn = this.widget.querySelector('.mr-collapse');
    collapseBtn.textContent = this.widget.classList.contains('collapsed') ? '+' : '−';
  }

  async analyzePageMood() {
    if (!this.isEnabled) return;
    
    this.lastAnalysis = Date.now();
    
    // Extract page content
    const content = this.extractPageContent();
    if (content.length < 100) return; // Skip very short content
    
    // Check cache
    const contentHash = this.hashString(content);
    if (this.analysisCache.has(contentHash)) {
      const cachedMood = this.analysisCache.get(contentHash);
      await this.updateMood(cachedMood, false);
      return;
    }

    this.updateStatus('Analisando mood...', true);
    
    try {
      // Analyze sentiment and content type
      const sentiment = this.analyzeSentiment(content);
      const contentType = this.analyzeContentType(content);
      const mood = this.determineMood(sentiment, contentType);
      
      // Cache result
      this.analysisCache.set(contentHash, mood);
      
      // Update mood if different
      if (mood !== this.currentMood) {
        await this.updateMood(mood, true);
      } else {
        this.updateStatus(`Mood: ${this.getMoodDisplay(mood)}`);
      }
      
    } catch (error) {
      console.error('Mood analysis error:', error);
      this.updateStatus('Erro na análise');
    }
  }

  extractPageContent() {
    // Priority order for content extraction
    const selectors = [
      'article',
      'main',
      '[role="main"]',
      '.content',
      '#content',
      '.post',
      '.article'
    ];

    let content = '';
    
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      if (element) {
        content = element.textContent || '';
        break;
      }
    }
    
    // Fallback to body content
    if (!content) {
      content = document.body.textContent || '';
    }
    
    // Clean and limit content
    content = content.replace(/\s+/g, ' ').trim();
    return content.substring(0, 5000); // Limit to 5000 chars for performance
  }

  analyzeSentiment(text) {
    // Advanced Portuguese sentiment analysis
    const words = text.toLowerCase().split(/\s+/);
    
    const positiveWords = [
      'feliz', 'alegre', 'bom', 'ótimo', 'excelente', 'maravilhoso', 'incrível',
      'amor', 'sucesso', 'vitória', 'conquista', 'celebração', 'festa', 'riso',
      'sorriso', 'esperança', 'otimismo', 'positivo', 'fantástico', 'perfeito',
      'beautiful', 'good', 'great', 'awesome', 'amazing', 'wonderful', 'excellent',
      'love', 'happy', 'joy', 'celebration', 'success', 'victory', 'hope'
    ];
    
    const negativeWords = [
      'triste', 'depressivo', 'mau', 'terrível', 'horrível', 'péssimo', 'ruim',
      'ódio', 'raiva', 'fracasso', 'derrota', 'problema', 'crise', 'morte',
      'dor', 'sofrimento', 'angústia', 'desespero', 'negativo', 'preocupação',
      'sad', 'bad', 'terrible', 'awful', 'hate', 'anger', 'failure', 'problem',
      'crisis', 'death', 'pain', 'suffering', 'worry', 'depression', 'anxiety'
    ];

    const energeticWords = [
      'rápido', 'energia', 'ação', 'movimento', 'dinâmico', 'ativo', 'corrida',
      'velocidade', 'urgente', 'intenso', 'poderoso', 'forte', 'explosivo',
      'fast', 'energy', 'action', 'movement', 'dynamic', 'active', 'speed',
      'intense', 'powerful', 'strong', 'explosive', 'urgent', 'quick'
    ];

    const calmWords = [
      'calmo', 'tranquilo', 'sereno', 'paz', 'relaxar', 'suave', 'gentil',
      'silêncio', 'meditação', 'contemplação', 'quieto', 'pacífico',
      'calm', 'peaceful', 'serene', 'quiet', 'gentle', 'soft', 'meditation',
      'relaxing', 'tranquil', 'silence', 'contemplation', 'still'
    ];

    let sentiment = 0;
    let energy = 0;
    let calmness = 0;
    
    words.forEach(word => {
      if (positiveWords.includes(word)) sentiment += 1;
      if (negativeWords.includes(word)) sentiment -= 1;
      if (energeticWords.includes(word)) energy += 1;
      if (calmWords.includes(word)) calmness += 1;
    });

    // Normalize by word count
    const wordCount = words.length;
    return {
      sentiment: sentiment / wordCount,
      energy: energy / wordCount,
      calmness: calmness / wordCount
    };
  }

  analyzeContentType(text) {
    const technicalKeywords = [
      'code', 'function', 'algorithm', 'programming', 'development', 'api',
      'database', 'server', 'javascript', 'python', 'html', 'css', 'react',
      'código', 'função', 'algoritmo', 'programação', 'desenvolvimento',
      'dados', 'servidor', 'tecnologia', 'software', 'sistema'
    ];

    const newsKeywords = [
      'breaking', 'news', 'report', 'according', 'sources', 'government',
      'notícia', 'relatório', 'segundo', 'fontes', 'governo', 'política',
      'economia', 'sociedade', 'mundo', 'país', 'presidente', 'ministro'
    ];

    const personalKeywords = [
      'i', 'me', 'my', 'personally', 'experience', 'feel', 'think',
      'eu', 'meu', 'minha', 'pessoalmente', 'experiência', 'sinto', 'penso'
    ];

    const words = text.toLowerCase();
    
    let technical = 0;
    let news = 0;
    let personal = 0;

    technicalKeywords.forEach(keyword => {
      if (words.includes(keyword)) technical++;
    });

    newsKeywords.forEach(keyword => {
      if (words.includes(keyword)) news++;
    });

    personalKeywords.forEach(keyword => {
      if (words.includes(keyword)) personal++;
    });

    return { technical, news, personal };
  }

  determineMood(sentiment, contentType) {
    const { sentiment: sentimentScore, energy, calmness } = sentiment;
    const { technical, news, personal } = contentType;

    // Technical content = focus mode
    if (technical > 2) {
      return 'focus';
    }

    // High energy content
    if (energy > 0.01) {
      return sentimentScore > 0 ? 'energetic' : 'neutral';
    }

    // Very positive content
    if (sentimentScore > 0.02) {
      return sentimentScore > 0.05 ? 'very_happy' : 'happy';
    }

    // Negative content
    if (sentimentScore < -0.02) {
      return sentimentScore < -0.05 ? 'sad' : 'melancholic';
    }

    // High calmness = ambient
    if (calmness > 0.01) {
      return 'neutral';
    }

    // Default neutral
    return 'neutral';
  }

  async updateMood(newMood, playMusic = true) {
    this.currentMood = newMood;
    
    // Update UI
    const moodInfo = this.widget.querySelector('.mr-mood-info');
    const moodText = moodInfo.querySelector('.mr-mood-text');
    const moodDesc = moodInfo.querySelector('.mr-mood-description');
    const moodIcon = this.widget.querySelector('.mr-mood-icon');
    
    const moodData = this.getMoodData(newMood);
    moodText.textContent = `Mood: ${moodData.name}`;
    moodDesc.textContent = moodData.description;
    moodIcon.textContent = moodData.icon;

    if (playMusic) {
      this.updateStatus('Mudando música...', true);
      
      try {
        const result = await this.sendMessage({
          type: 'MOOD_CHANGE',
          mood: newMood,
          content: this.pageContent.substring(0, 500)
        });

        if (result.success && result.changed) {
          this.updateStatus(`🎵 A tocar ${moodData.name}`);
          setTimeout(() => this.updateCurrentTrack(), 2000);
        } else {
          this.updateStatus(`Mood: ${moodData.name}`);
        }
      } catch (error) {
        this.updateStatus('Erro: ' + error.message);
      }
    }
  }

  getMoodData(mood) {
    const moodMap = {
      'very_happy': { name: 'Muito Feliz', icon: '🎉', description: 'Música energética e alegre' },
      'happy': { name: 'Feliz', icon: '😊', description: 'Música positiva e motivadora' },
      'neutral': { name: 'Neutro', icon: '😐', description: 'Música ambiente e relaxante' },
      'melancholic': { name: 'Melancólico', icon: '😔', description: 'Música reflexiva e suave' },
      'sad': { name: 'Triste', icon: '😢', description: 'Música calma e reconfortante' },
      'energetic': { name: 'Energético', icon: '⚡', description: 'Música dinâmica e motivadora' },
      'focus': { name: 'Foco', icon: '🧠', description: 'Lo-fi e instrumental para concentração' }
    };

    return moodMap[mood] || moodMap['neutral'];
  }

  getMoodDisplay(mood) {
    return this.getMoodData(mood).name;
  }

  async updateCurrentTrack() {
    try {
      const track = await this.sendMessage({ type: 'GET_CURRENT_TRACK' });
      
      if (track && track.item) {
        const trackInfo = this.widget.querySelector('.mr-track-info');
        const albumArt = trackInfo.querySelector('.mr-album-art');
        const trackName = trackInfo.querySelector('.mr-track-name');
        const artistName = trackInfo.querySelector('.mr-artist-name');
        
        albumArt.src = track.item.album.images[0]?.url || '';
        trackName.textContent = track.item.name;
        artistName.textContent = track.item.artists.map(a => a.name).join(', ');
        
        trackInfo.style.display = 'flex';
        
        // Update play/pause button
        const playBtn = this.widget.querySelector('.mr-control-btn.play');
        playBtn.textContent = track.is_playing ? '⏸' : '▶';
      }
    } catch (error) {
      console.log('Could not update track info:', error);
    }
  }

  async controlPlayback(action) {
    try {
      const result = await this.sendMessage({
        type: 'CONTROL_PLAYBACK',
        action: action
      });

      if (result.success) {
        // Update UI based on action
        if (action === 'play' || action === 'pause') {
          setTimeout(() => this.updateCurrentTrack(), 500);
        }
      }
    } catch (error) {
      this.updateStatus('Erro no controle: ' + error.message);
    }
  }

  updateStatus(message, isAnalyzing = false) {
    const status = this.widget.querySelector('.mr-status');
    status.textContent = message;
    status.classList.toggle('mr-analyzing', isAnalyzing);
  }

  hashString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return hash.toString();
  }

  async sendMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (response && response.error) {
          reject(new Error(response.error));
        } else {
          resolve(response);
        }
      });
    });
  }
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    // Small delay to ensure page content is loaded
    setTimeout(() => new MoodReaderAI(), 1000);
  });
} else {
  setTimeout(() => new MoodReaderAI(), 1000);
}

console.log('🎵 Mood Reader Content Script Loaded');