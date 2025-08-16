// Mood Reader - Spotify Integration Background Script

class SpotifyMoodEngine {
  constructor() {
    this.clientId = ''; // Será definido pelo utilizador
    this.accessToken = null;
    this.refreshToken = null;
    this.currentTrack = null;
    this.currentMood = 'neutral';
    this.isPlaying = false;
    
    // Playlists para diferentes moods (criadas dinamicamente)
    this.moodPlaylists = new Map();
    
    this.init();
  }

  async init() {
    // Carregar tokens salvos
    const stored = await chrome.storage.local.get(['spotifyTokens', 'clientId', 'moodPlaylists']);
    
    if (stored.clientId) {
      this.clientId = stored.clientId;
    }
    
    if (stored.spotifyTokens) {
      this.accessToken = stored.spotifyTokens.access_token;
      this.refreshToken = stored.spotifyTokens.refresh_token;
    }

    if (stored.moodPlaylists) {
      this.moodPlaylists = new Map(stored.moodPlaylists);
    }

    this.setupMessageHandlers();
    console.log('🎵 Mood Reader Spotify Engine initialized');
  }

  setupMessageHandlers() {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      this.handleMessage(request, sender, sendResponse);
      return true; // Keep message channel open for async responses
    });
  }

  async handleMessage(request, sender, sendResponse) {
    try {
      switch (request.type) {
        case 'SPOTIFY_AUTH':
          const authResult = await this.initiateSpotifyAuth();
          sendResponse(authResult);
          break;
          
        case 'SET_CLIENT_ID':
          this.clientId = request.clientId;
          await chrome.storage.local.set({ clientId: request.clientId });
          sendResponse({ success: true });
          break;
          
        case 'GET_AUTH_STATUS':
          sendResponse({ 
            isAuthenticated: !!this.accessToken,
            hasClientId: !!this.clientId 
          });
          break;
          
        case 'MOOD_CHANGE':
          const result = await this.handleMoodChange(request.mood, request.content);
          sendResponse(result);
          break;
          
        case 'GET_CURRENT_TRACK':
          const track = await this.getCurrentTrack();
          sendResponse(track);
          break;
          
        case 'CONTROL_PLAYBACK':
          const control = await this.controlPlayback(request.action);
          sendResponse(control);
          break;

        case 'GET_MOOD_STATS':
          sendResponse(await this.getMoodStats());
          break;
      }
    } catch (error) {
      console.error('Message handler error:', error);
      sendResponse({ error: error.message });
    }
  }

  async initiateSpotifyAuth() {
    if (!this.clientId) {
      throw new Error('Client ID não definido. Configura nas definições.');
    }

    const redirectUri = chrome.runtime.getURL('spotify-player.html');
    const scopes = [
      'user-read-playback-state',
      'user-modify-playback-state',
      'playlist-read-private',
      'playlist-modify-public',
      'playlist-modify-private',
      'user-read-currently-playing',
      'streaming'
    ].join(' ');

    const authUrl = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId,
      scope: scopes,
      redirect_uri: redirectUri,
      show_dialog: 'true'
    });

    // Open auth window
    const authTab = await chrome.tabs.create({ url: authUrl });
    
    return new Promise((resolve, reject) => {
      const checkForCode = setInterval(async () => {
        try {
          const tab = await chrome.tabs.get(authTab.id);
          if (tab.url && tab.url.includes('code=')) {
            clearInterval(checkForCode);
            chrome.tabs.remove(authTab.id);
            
            const code = new URL(tab.url).searchParams.get('code');
            const tokens = await this.exchangeCodeForTokens(code);
            
            this.accessToken = tokens.access_token;
            this.refreshToken = tokens.refresh_token;
            
            await chrome.storage.local.set({ spotifyTokens: tokens });
            await this.setupMoodPlaylists();
            
            resolve({ success: true, authenticated: true });
          }
        } catch (error) {
          // Tab was closed or error occurred
          clearInterval(checkForCode);
          reject(new Error('Autenticação cancelada'));
        }
      }, 1000);
      
      // Timeout after 5 minutes
      setTimeout(() => {
        clearInterval(checkForCode);
        reject(new Error('Timeout na autenticação'));
      }, 300000);
    });
  }

  async exchangeCodeForTokens(code) {
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': 'Basic ' + btoa(this.clientId + ':')
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: chrome.runtime.getURL('spotify-player.html')
      })
    });

    if (!response.ok) {
      throw new Error('Falha na autenticação Spotify');
    }

    return await response.json();
  }

  async refreshAccessToken() {
    if (!this.refreshToken) {
      throw new Error('Refresh token não disponível');
    }

    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': 'Basic ' + btoa(this.clientId + ':')
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: this.refreshToken
      })
    });

    if (!response.ok) {
      throw new Error('Falha ao renovar token');
    }

    const tokens = await response.json();
    this.accessToken = tokens.access_token;
    
    await chrome.storage.local.set({ 
      spotifyTokens: { 
        access_token: tokens.access_token, 
        refresh_token: this.refreshToken 
      } 
    });
  }

  async makeSpotifyRequest(endpoint, options = {}) {
    if (!this.accessToken) {
      throw new Error('Não autenticado no Spotify');
    }

    let response = await fetch(`https://api.spotify.com/v1${endpoint}`, {
      ...options,
      headers: {
        'Authorization': `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
        ...options.headers
      }
    });

    // If token expired, try to refresh
    if (response.status === 401) {
      await this.refreshAccessToken();
      response = await fetch(`https://api.spotify.com/v1${endpoint}`, {
        ...options,
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
          ...options.headers
        }
      });
    }

    if (!response.ok) {
      throw new Error(`Spotify API error: ${response.status}`);
    }

    return await response.json();
  }

  async setupMoodPlaylists() {
    // Create or find mood playlists
    const moodConfigs = {
      'very_happy': { 
        name: 'Mood Reader - Muito Feliz',
        description: 'Músicas energéticas para conteúdo muito positivo',
        seeds: { genres: ['pop', 'dance', 'happy'], target_energy: 0.9, target_valence: 0.9 }
      },
      'happy': { 
        name: 'Mood Reader - Feliz',
        description: 'Músicas alegres para conteúdo positivo',
        seeds: { genres: ['pop', 'indie'], target_energy: 0.7, target_valence: 0.8 }
      },
      'neutral': { 
        name: 'Mood Reader - Neutro',
        description: 'Músicas ambiente para conteúdo neutro',
        seeds: { genres: ['ambient', 'chill'], target_energy: 0.5, target_valence: 0.5 }
      },
      'melancholic': { 
        name: 'Mood Reader - Melancólico',
        description: 'Músicas calmas para conteúdo reflexivo',
        seeds: { genres: ['indie', 'alternative'], target_energy: 0.3, target_valence: 0.3 }
      },
      'sad': { 
        name: 'Mood Reader - Triste',
        description: 'Músicas suaves para conteúdo triste',
        seeds: { genres: ['acoustic', 'folk'], target_energy: 0.2, target_valence: 0.2 }
      },
      'energetic': { 
        name: 'Mood Reader - Energético',
        description: 'Músicas motivadoras para conteúdo dinâmico',
        seeds: { genres: ['electronic', 'rock'], target_energy: 0.8, target_valence: 0.6 }
      },
      'focus': { 
        name: 'Mood Reader - Foco',
        description: 'Lo-fi e instrumental para leitura técnica',
        seeds: { genres: ['ambient', 'classical'], target_energy: 0.3, target_instrumentalness: 0.8 }
      }
    };

    for (const [mood, config] of Object.entries(moodConfigs)) {
      if (!this.moodPlaylists.has(mood)) {
        const playlist = await this.createMoodPlaylist(config);
        this.moodPlaylists.set(mood, playlist.id);
      }
    }

    await chrome.storage.local.set({ 
      moodPlaylists: Array.from(this.moodPlaylists.entries()) 
    });
  }

  async createMoodPlaylist(config) {
    const user = await this.makeSpotifyRequest('/me');
    
    // Create playlist
    const playlist = await this.makeSpotifyRequest(`/users/${user.id}/playlists`, {
      method: 'POST',
      body: JSON.stringify({
        name: config.name,
        description: config.description,
        public: false
      })
    });

    // Get recommendations and add to playlist
    const recommendations = await this.makeSpotifyRequest('/recommendations?' + new URLSearchParams({
      limit: 50,
      ...config.seeds
    }));

    if (recommendations.tracks.length > 0) {
      const trackUris = recommendations.tracks.map(track => track.uri);
      await this.makeSpotifyRequest(`/playlists/${playlist.id}/tracks`, {
        method: 'POST',
        body: JSON.stringify({ uris: trackUris })
      });
    }

    return playlist;
  }

  async handleMoodChange(newMood, content) {
    if (newMood === this.currentMood) {
      return { success: true, changed: false };
    }

    console.log(`🎵 Mood change: ${this.currentMood} → ${newMood}`);
    
    const playlistId = this.moodPlaylists.get(newMood);
    if (!playlistId) {
      throw new Error(`Playlist para mood "${newMood}" não encontrada`);
    }

    // Get available devices
    const devices = await this.makeSpotifyRequest('/me/player/devices');
    if (devices.devices.length === 0) {
      throw new Error('Nenhum dispositivo Spotify ativo encontrado. Abre o Spotify primeiro.');
    }

    // Start playback
    await this.makeSpotifyRequest('/me/player/play', {
      method: 'PUT',
      body: JSON.stringify({
        context_uri: `spotify:playlist:${playlistId}`,
        device_id: devices.devices[0].id
      })
    });

    this.currentMood = newMood;
    this.isPlaying = true;

    return { 
      success: true, 
      changed: true, 
      mood: newMood,
      playlist: playlistId
    };
  }

  async getCurrentTrack() {
    try {
      const current = await this.makeSpotifyRequest('/me/player/currently-playing');
      return current;
    } catch (error) {
      return { error: error.message };
    }
  }

  async controlPlayback(action) {
    try {
      switch (action) {
        case 'pause':
          await this.makeSpotifyRequest('/me/player/pause', { method: 'PUT' });
          this.isPlaying = false;
          break;
        case 'play':
          await this.makeSpotifyRequest('/me/player/play', { method: 'PUT' });
          this.isPlaying = true;
          break;
        case 'next':
          await this.makeSpotifyRequest('/me/player/next', { method: 'POST' });
          break;
        case 'previous':
          await this.makeSpotifyRequest('/me/player/previous', { method: 'POST' });
          break;
      }
      return { success: true };
    } catch (error) {
      return { error: error.message };
    }
  }

  async getMoodStats() {
    return {
      currentMood: this.currentMood,
      isPlaying: this.isPlaying,
      availableMoods: Array.from(this.moodPlaylists.keys()),
      playlistsCreated: this.moodPlaylists.size
    };
  }
}

// Initialize the engine
const spotifyEngine = new SpotifyMoodEngine();