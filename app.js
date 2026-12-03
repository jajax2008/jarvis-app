/* J.A.R.V.I.S PWA logic — OpenAI API compat + Web Speech API */
const STORAGE_KEY = 'jarvis_config_v1';

const defaults = {
  apiBase: 'https://brain-jarvis.jasper-esclamado02.workers.dev/v1',
  apiKey: '',
  apiModel: 'openai/gpt-oss-120b',
  voiceReplies: true,
};

let config = { ...defaults };
let state = 'idle'; // idle | listening | processing | speaking | error
let recognition = null;
let currentUtterance = null;
let conversation = [];

// UI refs
const $ = (id) => document.getElementById(id);
const orb = $('orb');
const statusEl = $('status');
const chatLog = $('chatLog');
const textForm = $('textForm');
const textInput = $('textInput');
const settingsDrawer = $('settingsDrawer');
const drawerScrim = $('drawerScrim');
const settingsBtn = $('settingsBtn');
const closeSettings = $('closeSettings');
const saveSettings = $('saveSettings');
const testConnBtn = $('testConn');
const settingsMsg = $('settingsMsg');

// Load stored settings
function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) config = { ...defaults, ...JSON.parse(raw) };
  } catch (e) {
    console.error('Config load error', e);
  }
  $('apiBase').value = config.apiBase || '';
  $('apiKey').value = config.apiKey || '';
  $('apiModel').value = config.apiModel || '';
  $('voiceReplies').checked = config.voiceReplies !== false;
}

function saveConfigFromUI() {
  let rawBase = $('apiBase').value.trim() || defaults.apiBase;
  if (rawBase && !/^https?:\/\//i.test(rawBase)) {
    rawBase = 'https://' + rawBase;
  }
  rawBase = rawBase.replace(/\/+$/, '');

  config = {
    apiBase: rawBase,
    apiKey: $('apiKey').value.trim(),
    apiModel: $('apiModel').value.trim() || defaults.apiModel,
    voiceReplies: $('voiceReplies').checked,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    showSettingsMsg('Settings saved.', 'ok');
  } catch (e) {
    showSettingsMsg('Failed to save settings.', 'err');
  }
}

function showSettingsMsg(txt, type = '') {
  settingsMsg.textContent = txt;
  settingsMsg.className = `settings-msg ${type}`;
}

// Drawer controls
function toggleDrawer(open) {
  settingsDrawer.classList.toggle('open', open);
  drawerScrim.classList.toggle('open', open);
  settingsDrawer.setAttribute('aria-hidden', !open);
}

settingsBtn.addEventListener('click', () => toggleDrawer(true));
closeSettings.addEventListener('click', () => toggleDrawer(false));
drawerScrim.addEventListener('click', () => toggleDrawer(false));
saveSettings.addEventListener('click', () => {
  saveConfigFromUI();
  setTimeout(() => toggleDrawer(false), 400);
});

testConnBtn.addEventListener('click', async () => {
  saveConfigFromUI();
  showSettingsMsg('Testing connection...', '');
  try {
    const res = await callLLM([{ role: 'user', content: 'Reply with "Online."' }]);
    if (res) showSettingsMsg('Connection successful!', 'ok');
  } catch (err) {
    showSettingsMsg(`Error: ${err.message || err}`, 'err');
  }
});

// State manager
function setState(newState, text) {
  state = newState;
  document.body.className = newState;
  if (text) statusEl.textContent = text;
}

// Speech Recognition setup
function initSpeech() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    statusEl.textContent = 'Speech input not supported on this browser. Use text below.';
    return;
  }
  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = 'en-US';

  recognition.onstart = () => {
    setState('listening', 'Listening...');
  };

  recognition.onresult = (evt) => {
    let transcript = '';
    for (let i = evt.resultIndex; i < evt.results.length; i++) {
      transcript += evt.results[i][0].transcript;
    }
    if (evt.results[0].isFinal) {
      processUserQuery(transcript);
    } else {
      statusEl.textContent = `"${transcript}"`;
    }
  };

  recognition.onerror = (evt) => {
    console.warn('Speech Rec Error:', evt.error);
    if (evt.error !== 'no-speech') {
      setState('error', `Speech error: ${evt.error}`);
    } else {
      setState('idle', 'Online. Tap the orb to talk.');
    }
  };

  recognition.onend = () => {
    if (state === 'listening') {
      setState('idle', 'Online. Tap the orb to talk.');
    }
  };
}

function toggleListening() {
  stopSpeaking();
  if (state === 'listening') {
    recognition?.stop();
    setState('idle', 'Online. Tap the orb to talk.');
    return;
  }
  if (!recognition) {
    statusEl.textContent = 'Voice input not supported; type a message below.';
    textInput.focus();
    return;
  }
  try {
    recognition.start();
  } catch (e) {
    console.warn('Rec start error', e);
  }
}

// Text synthesis (TTS)
function speak(text) {
  if (!config.voiceReplies || !('speechSynthesis' in window)) {
    setState('idle', 'Online. Tap the orb to talk.');
    return;
  }
  stopSpeaking();

  const clean = text.replace(/[*_#`~]/g, '');
  currentUtterance = new SpeechSynthesisUtterance(clean);
  currentUtterance.rate = 1.05;
  currentUtterance.pitch = 0.95;

  const voices = speechSynthesis.getVoices();
  const preferred = voices.find((v) => v.lang.startsWith('en') && /natural|google|male|alex|daniel/i.test(v.name)) || voices.find((v) => v.lang.startsWith('en'));
  if (preferred) currentUtterance.voice = preferred;

  currentUtterance.onstart = () => setState('speaking', 'Speaking...');
  currentUtterance.onend = () => setState('idle', 'Online. Tap the orb to talk.');
  currentUtterance.onerror = () => setState('idle', 'Online. Tap the orb to talk.');

  speechSynthesis.speak(currentUtterance);
}

function stopSpeaking() {
  if ('speechSynthesis' in window && speechSynthesis.speaking) {
    speechSynthesis.cancel();
  }
}

// OpenAI-compatible chat completion API caller
async function callLLM(messages) {
  let base = (config.apiBase || defaults.apiBase).trim();
  if (base && !/^https?:\/\//i.test(base)) {
    base = 'https://' + base;
  }
  base = base.replace(/\/+$/, '');
  const url = `${base}/chat/completions`;

  const headers = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers['Authorization'] = `Bearer ${config.apiKey}`;

  const body = JSON.stringify({
    model: config.apiModel || defaults.apiModel,
    messages: [
      {
        role: 'system',
        content: 'You are J.A.R.V.I.S., a concise, highly intelligent, futuristic AI assistant. Keep responses brief, direct, elegant, and ready to be spoken aloud unless detailed analysis is requested.',
      },
      ...messages,
    ],
    temperature: 0.7,
  });

  const res = await fetch(url, { method: 'POST', headers, body });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`API HTTP ${res.status}: ${errText.slice(0, 100) || res.statusText}`);
  }
  const data = await res.json();
  const choice = data.choices?.[0]?.message?.content;
  if (!choice) throw new Error('Invalid response structure from API router');
  return choice;
}

// Process query logic
async function processUserQuery(text) {
  if (!text || !text.trim()) return;
  const query = text.trim();

  addMsg('user', query);
  conversation.push({ role: 'user', content: query });
  if (conversation.length > 20) conversation = conversation.slice(-20);

  setState('processing', 'J.A.R.V.I.S is thinking...');

  try {
    const reply = await callLLM(conversation);
    conversation.push({ role: 'assistant', content: reply });
    addMsg('jarvis', reply);
    speak(reply);
  } catch (err) {
    console.error('LLM error', err);
    const errReply = `Apologies. I encountered an issue: ${err.message || 'Unable to connect to router.'}`;
    addMsg('jarvis', errReply);
    setState('error', 'Connection error. Check settings.');
    speak('Connection error. Please check your API settings.');
  }
}

function addMsg(who, text) {
  const div = document.createElement('div');
  div.className = `msg ${who}`;

  const label = document.createElement('span');
  label.className = 'who';
  label.textContent = who === 'user' ? 'YOU' : 'J.A.R.V.I.S';

  const body = document.createElement('div');
  body.textContent = text;

  div.appendChild(label);
  div.appendChild(body);
  chatLog.appendChild(div);
  chatLog.scrollTop = chatLog.scrollHeight;
}

// Event Listeners
orb.addEventListener('click', toggleListening);

textForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = textInput.value;
  if (!text.trim()) return;
  textInput.value = '';
  processUserQuery(text);
});

// PWA Service Worker Registration
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('SW registration failed:', err);
    });
  });
}

// Init
loadConfig();
initSpeech();
if ('speechSynthesis' in window) {
  speechSynthesis.onvoiceschanged = () => {};
}
