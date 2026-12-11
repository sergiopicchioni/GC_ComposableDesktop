/**
 * Genesys Cloud - Composable Desktop SDK Controller
 * 
 * Basato sulla specifica ufficiale Genesys Composable Desktop:
 * - Broker: https://apps.{region}/crm-embeddable-desktop/index.html
 * - Component: https://apps.{region}/crm-embeddable-desktop/component.html#/{route}?size={size}&scope={scope}
 * 
 * Implementa i protocolli postMessage per:
 * - REGISTRATION_REQUEST / REGISTRATION_RESPONSE
 * - GET_STATUS / STATUS_UPDATE
 * - SET_INTERACTION / INTERACTION_UPDATE
 * - SET_LOCALE / LOCALE_UPDATE
 */

(function () {
  'use strict';

  // Configurazione di default
  const STORAGE_KEY = 'genesys_composable_desktop_cfg';
  const DEFAULT_CONFIG = {
    region: 'mypurecloud.ie', // Default EMEA Ireland (stessa regione del progetto PEF)
    componentId: 'comp-asystel-' + Math.random().toString(36).substring(2, 8),
    componentName: 'GENESYS_CLOUD_COMPOSABLE_DESKTOP',
    interactionId: 'c4154c34-9e65-4e7e-a7e6-' + Math.random().toString(36).substring(2, 10),
    locale: 'it',
    autoRegister: true,
    showBrokerUi: true,
    miniBrokerUi: true
  };

  // Stato dell'applicazione
  const state = {
    config: Object.assign({}, DEFAULT_CONFIG),
    isBrokerReady: false,
    isAuthenticated: false,
    isRegistered: false,
    webSocketConnected: false,
    activeLogsFilter: 'all',
    logs: []
  };

  // Elementi DOM & Shared Auth
  let dom = {};
  let gcAuth = null;

  // Inizializzazione al DOMContentLoaded
  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    cacheDom();
    loadStoredConfig();

    if (window.GCAuth) {
      gcAuth = window.GCAuth.createClient({
        appKey: 'composable',
        defaultClientId: '3f58b8d4-f9e5-4107-a51b-84f8cc913af3',
        defaultRegion: state.config.region || 'mypurecloud.ie'
      });
      const cb = await gcAuth.handleCallback();
      if (cb.handled && cb.isPopup) return;
      const sharedCfg = gcAuth.getConfig();
      if (sharedCfg.region) {
        state.config.region = sharedCfg.region;
      }
      const existingToken = gcAuth.getToken();
      if (existingToken && dom.agentAuthTokenInput) {
        dom.agentAuthTokenInput.value = existingToken;
      } else if (!existingToken && gcAuth.isInsideIframe()) {
        gcAuth.autoLoginIfIframe().then((auto) => {
          if (auto && auto.token && dom.agentAuthTokenInput) {
            dom.agentAuthTokenInput.value = auto.token;
            log('Auth', 'Auto-login OAuth PKCE condiviso completato!', null, 'in');
          }
        });
      }
    }

    bindEvents();
    setupMessageListener();
    updateUiFromConfig();
    updateBrokerAndGadgetUrls();
    log('System', 'Inizializzazione completata. In ascolto su postMessage...', null, 'in');
  }

  function cacheDom() {
    dom = {
      // Navbar & Region
      regionSelect: document.getElementById('regionSelect'),
      agentPresencePill: document.getElementById('agentPresencePill'),
      agentPresenceText: document.getElementById('agentPresenceText'),
      brokerStatusPill: document.getElementById('brokerStatusPill'),
      brokerStatusText: document.getElementById('brokerStatusText'),
      authStatusPill: document.getElementById('authStatusPill'),
      authStatusText: document.getElementById('authStatusText'),
      wsStatusPill: document.getElementById('wsStatusPill'),
      wsStatusText: document.getElementById('wsStatusText'),
      regStatusPill: document.getElementById('regStatusPill'),
      regStatusText: document.getElementById('regStatusText'),

      // Config Fields
      componentIdInput: document.getElementById('componentIdInput'),
      btnGenComponentId: document.getElementById('btnGenComponentId'),
      componentNameInput: document.getElementById('componentNameInput'),
      interactionIdInput: document.getElementById('interactionIdInput'),
      btnGenInteractionId: document.getElementById('btnGenInteractionId'),
      localeSelect: document.getElementById('localeSelect'),
      autoRegisterCheckbox: document.getElementById('autoRegisterCheckbox'),
      brokerVisibilitySelect: document.getElementById('brokerVisibilitySelect'),
      brokerBox: document.getElementById('brokerBox'),

      // Iframes
      brokerIframe: document.getElementById('brokerIframe'),
      gadgetCopilotIframe: document.getElementById('gadgetCopilotIframe'),
      gadgetScripterIframe: document.getElementById('gadgetScripterIframe'),
      gadgetAcwIframe: document.getElementById('gadgetAcwIframe'),

      // Action Buttons
      btnGetStatus: document.getElementById('btnGetStatus'),
      btnRegister: document.getElementById('btnRegister'),
      btnSetLocale: document.getElementById('btnSetLocale'),
      btnSendDefaultScope: document.getElementById('btnSendDefaultScope'),
      btnSendScope1: document.getElementById('btnSendScope1'),
      btnSendScope2: document.getElementById('btnSendScope2'),
      btnBroadcastInteraction: document.getElementById('btnBroadcastInteraction'),
      btnReloadBroker: document.getElementById('btnReloadBroker'),

      // CRM Simulation
      btnSimulateIncomingCall: document.getElementById('btnSimulateIncomingCall'),
      btnSimulateWrapUp: document.getElementById('btnSimulateWrapUp'),
      crmCallStatus: document.getElementById('crmCallStatus'),
      crmCallerNumber: document.getElementById('crmCallerNumber'),
      crmCallerName: document.getElementById('crmCallerName'),
      crmQueueName: document.getElementById('crmQueueName'),
      crmInteractionId: document.getElementById('crmInteractionId'),

      // Agent Presence & Status
      agentPresenceSelect: document.getElementById('agentPresenceSelect'),
      agentAuthTokenInput: document.getElementById('agentAuthTokenInput'),
      btnOAuthLogin: document.getElementById('btnOAuthLogin'),
      btnUpdateAgentStatus: document.getElementById('btnUpdateAgentStatus'),
      btnGetAgentPresence: document.getElementById('btnGetAgentPresence'),

      // Softphone PEF Floating
      btnToggleSoftphone: document.getElementById('btnToggleSoftphone'),
      floatingSoftphoneContainer: document.getElementById('floatingSoftphoneContainer'),
      floatingSoftphoneHeader: document.getElementById('floatingSoftphoneHeader'),
      btnMinimizeSoftphone: document.getElementById('btnMinimizeSoftphone'),
      btnCloseSoftphone: document.getElementById('btnCloseSoftphone'),
      softphoneIframe: document.getElementById('softphoneIframe'),

      // Logs
      logsTerminal: document.getElementById('logsTerminal'),
      btnClearLogs: document.getElementById('btnClearLogs'),
      btnCopyLogs: document.getElementById('btnCopyLogs'),
      logFilters: document.querySelectorAll('.filter-btn'),
      autoScrollCheckbox: document.getElementById('autoScrollCheckbox')
    };
  }

  function loadStoredConfig() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        state.config = Object.assign({}, DEFAULT_CONFIG, parsed);
      }
    } catch (e) {
      console.warn('Errore lettura localStorage:', e);
    }
  }

  function saveConfig() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.config));
    } catch (e) {
      console.warn('Errore scrittura localStorage:', e);
    }
  }

  function updateUiFromConfig() {
    if (dom.regionSelect) dom.regionSelect.value = state.config.region;
    if (dom.componentIdInput) dom.componentIdInput.value = state.config.componentId;
    if (dom.componentNameInput) dom.componentNameInput.value = state.config.componentName;
    if (dom.interactionIdInput) dom.interactionIdInput.value = state.config.interactionId;
    if (dom.localeSelect) dom.localeSelect.value = state.config.locale;
    if (dom.autoRegisterCheckbox) dom.autoRegisterCheckbox.checked = state.config.autoRegister;
    if (dom.crmInteractionId) dom.crmInteractionId.textContent = state.config.interactionId;
  }

  function bindEvents() {
    // Region change
    dom.regionSelect.addEventListener('change', function () {
      state.config.region = this.value;
      saveConfig();
      log('Config', `Regione modificata: ${state.config.region}. Ricarico Broker e Gadget...`, null, 'out');
      resetStatusIndicators();
      updateBrokerAndGadgetUrls();
    });

    // Inputs change
    dom.componentIdInput.addEventListener('change', function () {
      state.config.componentId = this.value.trim();
      saveConfig();
    });

    dom.btnGenComponentId.addEventListener('click', function () {
      state.config.componentId = 'comp-' + Math.random().toString(36).substring(2, 9);
      dom.componentIdInput.value = state.config.componentId;
      saveConfig();
      log('Config', `Generato nuovo Component ID: ${state.config.componentId}`, null, 'out');
    });

    dom.componentNameInput.addEventListener('change', function () {
      state.config.componentName = this.value.trim();
      saveConfig();
    });

    dom.interactionIdInput.addEventListener('change', function () {
      state.config.interactionId = this.value.trim();
      if (dom.crmInteractionId) dom.crmInteractionId.textContent = state.config.interactionId;
      saveConfig();
    });

    dom.btnGenInteractionId.addEventListener('click', function () {
      const newId = generateUuid();
      state.config.interactionId = newId;
      dom.interactionIdInput.value = newId;
      if (dom.crmInteractionId) dom.crmInteractionId.textContent = newId;
      saveConfig();
      log('Config', `Generato nuovo Interaction ID: ${newId}`, null, 'out');
    });

    dom.localeSelect.addEventListener('change', function () {
      state.config.locale = this.value;
      saveConfig();
      setLocale(state.config.locale);
    });

    dom.autoRegisterCheckbox.addEventListener('change', function () {
      state.config.autoRegister = this.checked;
      saveConfig();
    });

    dom.brokerVisibilitySelect.addEventListener('change', function () {
      handleBrokerVisibilityChange(this.value);
    });

    // Actions
    dom.btnGetStatus.addEventListener('click', () => getStatus('manual'));
    dom.btnRegister.addEventListener('click', () => registerComponent());
    dom.btnSetLocale.addEventListener('click', () => setLocale(state.config.locale));

    dom.btnSendDefaultScope.addEventListener('click', () => {
      setInteraction('default', null, state.config.interactionId);
      highlightGadget('gadgetCopilotCard');
    });

    dom.btnSendScope1.addEventListener('click', () => {
      setInteraction('embedded', 'scope-1', state.config.interactionId);
      highlightGadget('gadgetScripterCard');
    });

    dom.btnSendScope2.addEventListener('click', () => {
      setInteraction('embedded', 'scope-2', state.config.interactionId);
      highlightGadget('gadgetAcwCard');
    });

    dom.btnBroadcastInteraction.addEventListener('click', () => {
      broadcastInteraction(state.config.interactionId);
    });

    dom.btnReloadBroker.addEventListener('click', () => {
      log('Broker', 'Ricarica manuale del Broker iframe richiesta...', null, 'out');
      resetStatusIndicators();
      updateBrokerAndGadgetUrls();
    });

    // CRM Simulation
    dom.btnSimulateIncomingCall.addEventListener('click', simulateIncomingCall);
    dom.btnSimulateWrapUp.addEventListener('click', simulateWrapUp);

    // Agent Presence
    if (dom.btnUpdateAgentStatus) {
      dom.btnUpdateAgentStatus.addEventListener('click', function () {
        const selected = dom.agentPresenceSelect.value;
        setAgentPresence(selected, true);
      });
    }

    if (dom.btnGetAgentPresence) {
      dom.btnGetAgentPresence.addEventListener('click', function () {
        fetchLiveAgentPresence();
      });
    }

    if (dom.btnOAuthLogin) {
      dom.btnOAuthLogin.addEventListener('click', async function () {
        if (!gcAuth) return;
        gcAuth.setConfig({ region: state.config.region });
        try {
          const token = await gcAuth.loginWithPopup();
          if (dom.agentAuthTokenInput) dom.agentAuthTokenInput.value = token;
          log('Auth', 'Login OAuth PKCE condiviso completato!', null, 'in');
        } catch (err) {
          log('Auth Error', err.message, null, 'err');
        }
      });
    }

    if (dom.agentPresenceSelect) {
      dom.agentPresenceSelect.addEventListener('change', function () {
        setAgentPresence(this.value, false);
      });
    }

    // Softphone PEF toggle
    if (dom.btnToggleSoftphone) {
      dom.btnToggleSoftphone.addEventListener('click', toggleSoftphone);
    }
    if (dom.btnCloseSoftphone) {
      dom.btnCloseSoftphone.addEventListener('click', closeSoftphone);
    }
    if (dom.btnMinimizeSoftphone) {
      dom.btnMinimizeSoftphone.addEventListener('click', function () {
        dom.floatingSoftphoneContainer.classList.toggle('minimized');
        this.textContent = dom.floatingSoftphoneContainer.classList.contains('minimized') ? '▲' : '−';
      });
    }

    if (dom.floatingSoftphoneHeader) {
      let isDragging = false;
      let offset = { x: 0, y: 0 };
      dom.floatingSoftphoneHeader.addEventListener('mousedown', (e) => {
        if (e.target.tagName === 'BUTTON') return;
        isDragging = true;
        const rect = dom.floatingSoftphoneContainer.getBoundingClientRect();
        offset.x = e.clientX - rect.left;
        offset.y = e.clientY - rect.top;
      });
      document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        dom.floatingSoftphoneContainer.style.left = (e.clientX - offset.x) + 'px';
        dom.floatingSoftphoneContainer.style.top = (e.clientY - offset.y) + 'px';
        dom.floatingSoftphoneContainer.style.bottom = 'auto';
        dom.floatingSoftphoneContainer.style.right = 'auto';
      });
      document.addEventListener('mouseup', () => { isDragging = false; });
    }

    // Logs Controls
    dom.btnClearLogs.addEventListener('click', () => {
      state.logs = [];
      dom.logsTerminal.innerHTML = '';
      log('System', 'Console di log azzerata.', null, 'in');
    });

    dom.btnCopyLogs.addEventListener('click', () => {
      const fullText = state.logs.map(l => `[${l.time}] [${l.dir.toUpperCase()}] ${l.type}: ${l.details ? JSON.stringify(l.details) : ''}`).join('\n');
      navigator.clipboard.writeText(fullText).then(() => {
        alert('Log copiati negli appunti!');
      }).catch(err => {
        console.error('Errore copia appunti:', err);
      });
    });

    dom.logFilters.forEach(btn => {
      btn.addEventListener('click', function () {
        dom.logFilters.forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        state.activeLogsFilter = this.getAttribute('data-filter');
        renderLogs();
      });
    });

    // Gadget header actions (reload / open external)
    document.querySelectorAll('.btn-reload-gadget').forEach(btn => {
      btn.addEventListener('click', function () {
        const targetId = this.getAttribute('data-target');
        const iframe = document.getElementById(targetId);
        if (iframe) {
          const currentSrc = iframe.src;
          iframe.src = 'about:blank';
          setTimeout(() => { iframe.src = currentSrc; }, 100);
          log('Gadget', `Ricarica gadget ${targetId}...`, null, 'out');
        }
      });
    });
  }

  function handleBrokerVisibilityChange(val) {
    if (val === 'hidden') {
      dom.brokerBox.classList.add('hidden');
      dom.brokerIframe.style.height = '0px';
    } else if (val === 'mini') {
      dom.brokerBox.classList.remove('hidden');
      dom.brokerIframe.style.height = '60px';
    } else if (val === 'full') {
      dom.brokerBox.classList.remove('hidden');
      dom.brokerIframe.style.height = '180px';
    }
  }

  function toggleSoftphone() {
    if (!dom.floatingSoftphoneContainer) return;
    const isHidden = dom.floatingSoftphoneContainer.classList.contains('hidden');
    if (isHidden) {
      openSoftphone();
    } else {
      closeSoftphone();
    }
  }

  function openSoftphone() {
    if (!dom.floatingSoftphoneContainer) return;
    dom.floatingSoftphoneContainer.classList.remove('hidden');
    dom.floatingSoftphoneContainer.classList.remove('minimized');
    if (dom.btnMinimizeSoftphone) dom.btnMinimizeSoftphone.textContent = '−';

    const region = state.config.region;
    const pefUrl = `https://apps.${region}/crm/embeddableFramework.html?dedicatedLoginWindow=true&enableFrameworkClientId=true`;
    if (dom.softphoneIframe.src === 'about:blank' || !dom.softphoneIframe.src.includes(region)) {
      dom.softphoneIframe.src = pefUrl;
      log('Softphone', `Barra telefonica PEF aperta da: ${pefUrl}`, null, 'out');
    }
  }

  function closeSoftphone() {
    if (dom.floatingSoftphoneContainer) {
      dom.floatingSoftphoneContainer.classList.add('hidden');
    }
  }

  function updateBrokerAndGadgetUrls() {
    const region = state.config.region;
    const mini = state.config.miniBrokerUi ? 'mini-display-type=true&' : '';
    const showUi = state.config.showBrokerUi ? 'show-broker-ui=true' : 'show-broker-ui=false';

    // Broker URL
    const brokerUrl = `https://apps.${region}/crm-embeddable-desktop/index.html?${mini}${showUi}`;
    dom.brokerIframe.src = brokerUrl;

    // Component URLs (Gadgets)
    // 1. Copilot (default scope)
    const copilotUrl = `https://apps.${region}/crm-embeddable-desktop/component.html#/copilot?size=small&scope=default`;
    dom.gadgetCopilotIframe.src = copilotUrl;

    // 2. Scripter (embedded scope-1)
    const scripterUrl = `https://apps.${region}/crm-embeddable-desktop/component.html#/scripter?size=small&scope=embedded&scopeId=scope-1`;
    dom.gadgetScripterIframe.src = scripterUrl;

    // 3. ACW (embedded scope-2)
    const acwUrl = `https://apps.${region}/crm-embeddable-desktop/component.html#/acw?size=small&scope=embedded&scopeId=scope-2`;
    dom.gadgetAcwIframe.src = acwUrl;

    log('Broker', `URL Broker impostato: ${brokerUrl}`, null, 'out');
  }

  // =========================================================================
  // GESTIONE POSTMESSAGE (BROKER <-> HOST)
  // =========================================================================

  function setupMessageListener() {
    window.addEventListener('message', function (event) {
      let message = event.data;

      // Parsing se il messaggio arriva come stringa JSON
      if (typeof message === 'string') {
        try {
          message = JSON.parse(message);
        } catch (e) {
          // Messaggio non JSON (es. messaggi interni del browser o di estensioni)
          return;
        }
      }

      if (!message || typeof message !== 'object') return;
      const { type, data } = message;

      // Gestione eventi standard PEF (Private Embeddable Framework) se presente una barra telefonica
      if (type === 'screenPop' || type === 'interactionSubscription' || type === 'userActionSubscription' || message.type === 'screenPop') {
        handlePefMessage(type || message.type, data || message.data);
        return;
      }

      // Filtra solo i messaggi del protocollo Genesys Composable Desktop
      if (!type || !type.startsWith('Genesys.ComposableDesktop')) {
        return;
      }

      handleComposableDesktopMessage(type, data);
    });
  }

  function handlePefMessage(type, data) {
    log(type, `Messaggio ricevuto dal Softphone telefonico (PEF)`, data, 'in');

    let interaction = null;
    if (data && data.interaction) {
      interaction = data.interaction;
    } else if (data && typeof data === 'object') {
      interaction = data;
    }

    if (interaction) {
      const interactionId = interaction.id || (interaction.old && interaction.old.id);
      if (interactionId) {
        log('ScreenPop', `🎯 Chiamata in ingresso rilevata (${interactionId}). Sincronizzazione automatica con Copilot, Scripter e ACW...`, interaction, 'out');

        // Aggiorna scheda CRM
        if (dom.crmCallStatus) {
          dom.crmCallStatus.textContent = 'Chiamata in arrivo / Connessa';
          dom.crmCallStatus.style.color = 'var(--success-dark)';
        }
        if (dom.crmCallerName && (interaction.name || interaction.remoteName)) {
          dom.crmCallerName.textContent = interaction.name || interaction.remoteName;
        }
        if (dom.crmCallerNumber && (interaction.remoteAddress || interaction.address)) {
          dom.crmCallerNumber.textContent = interaction.remoteAddress || interaction.address;
        }
        if (dom.crmQueueName && interaction.queueName) {
          dom.crmQueueName.textContent = interaction.queueName;
        }
        if (dom.crmInteractionId) {
          dom.crmInteractionId.textContent = interactionId;
        }

        state.config.interactionId = interactionId;
        if (dom.interactionIdInput) {
          dom.interactionIdInput.value = interactionId;
        }
        saveConfig();

        // Invia l'interazione al Broker Composable Desktop
        broadcastInteraction(interactionId);
        setAgentPresence('BUSY', false);
      }
    }
  }

  function handleComposableDesktopMessage(type, data) {
    log(type, `Messaggio ricevuto dal Broker`, data, 'in');

    switch (type) {
      case 'Genesys.ComposableDesktop.STATUS_UPDATE':
        handleStatusUpdate(data);
        break;

      case 'Genesys.ComposableDesktop.REGISTRATION_RESPONSE':
        handleRegistrationResponse(data);
        break;

      case 'Genesys.ComposableDesktop.INTERACTION_UPDATE':
        handleInteractionUpdate(data);
        break;

      case 'Genesys.ComposableDesktop.LOCALE_UPDATE':
        handleLocaleUpdate(data);
        break;

      default:
        console.log('[ComposableDesktop] Messaggio non gestito specificatamente:', type, data);
        break;
    }
  }

  function handleStatusUpdate(data) {
    state.isBrokerReady = true;
    updateStatusPill(dom.brokerStatusPill, dom.brokerStatusText, 'Pronto (Handshake)', 'online');

    if (data) {
      // Autenticazione
      if (typeof data.authenticated === 'boolean') {
        state.isAuthenticated = data.authenticated;
        if (state.isAuthenticated) {
          updateStatusPill(dom.authStatusPill, dom.authStatusText, 'Autenticato', 'online');
        } else {
          updateStatusPill(dom.authStatusPill, dom.authStatusText, 'Non autenticato (Login necessario)', 'warning');
        }
      }

      // WebSocket
      if (typeof data.webSocket === 'boolean' || typeof data.connected === 'boolean') {
        const isWs = data.webSocket || data.connected;
        state.webSocketConnected = isWs;
        if (isWs) {
          updateStatusPill(dom.wsStatusPill, dom.wsStatusText, 'Online', 'online');
        } else {
          updateStatusPill(dom.wsStatusPill, dom.wsStatusText, 'Offline / In attesa', 'offline');
        }
      }

      // Auto-Registration all'handshake o all'evento iniziale
      if (data.contextId === 'handshake' || data.contextId === 'initial') {
        log('Broker', `Handshake confermato (contextId: ${data.contextId}).`, data, 'in');
        if (state.config.autoRegister && !state.isRegistered) {
          log('SDK', 'Auto-registrazione componente abilitata: invio REGISTRATION_REQUEST...', null, 'out');
          registerComponent();
        }
      }

      // Se autenticato e registrato, sincronizza l'interazione
      if (state.isRegistered && state.isAuthenticated && state.config.interactionId) {
        log('SDK', `Broker autenticato e registrato. Sincronizzazione interazione iniziale: ${state.config.interactionId}`, null, 'out');
        setInteraction('default', null, state.config.interactionId);
      }
    }
  }

  function handleRegistrationResponse(data) {
    state.isRegistered = true;
    updateStatusPill(dom.regStatusPill, dom.regStatusText, 'Registrato', 'online');
    log('Registration', `Componente "${state.config.componentName}" registrato con successo!`, data, 'in');
  }

  function handleInteractionUpdate(data) {
    log('Interaction', `Aggiornamento interazione ricevuto dal Broker`, data, 'in');
    if (data && data.interactionId) {
      if (dom.crmInteractionId) dom.crmInteractionId.textContent = data.interactionId;
    }
  }

  function handleLocaleUpdate(data) {
    log('Locale', `Lingua aggiornata dal Broker`, data, 'in');
  }

  // =========================================================================
  // METODI DI COMUNICAZIONE IN USCITA VERSO IL BROKER (HOST -> BROKER)
  // =========================================================================

  function postToBroker(payload) {
    if (!dom.brokerIframe || !dom.brokerIframe.contentWindow) {
      log('Error', 'Iframe del Broker non accessibile.', null, 'err');
      return;
    }

    try {
      dom.brokerIframe.contentWindow.postMessage(payload, '*');
      log(payload.type, `Messaggio inviato al Broker`, payload.data, 'out');
    } catch (e) {
      log('Error', `Eccezione invio postMessage: ${e.message}`, null, 'err');
    }
  }

  function getStatus(contextId) {
    const ctx = contextId || 'handshake';
    postToBroker({
      type: 'Genesys.ComposableDesktop.GET_STATUS',
      data: {
        componentId: state.config.componentId,
        contextId: ctx
      }
    });
  }

  function registerComponent() {
    if (!validateRequiredConfig(['componentId', 'componentName'])) return;

    postToBroker({
      type: 'Genesys.ComposableDesktop.REGISTRATION_REQUEST',
      data: {
        componentId: state.config.componentId,
        contextId: generateUuid().substring(0, 8),
        name: state.config.componentName
      }
    });
  }

  function setInteraction(scope, scopeId, interactionId) {
    if (!validateRequiredConfig(['componentId'])) return;

    const targetInteractionId = interactionId || state.config.interactionId;
    if (!targetInteractionId) {
      log('Warning', 'Specificare un Interaction ID valido prima di inviare.', null, 'warn');
      return;
    }

    const payloadData = {
      componentId: state.config.componentId,
      contextId: generateUuid().substring(0, 8),
      scope: scope || 'default',
      interactionId: targetInteractionId
    };

    if (scopeId) {
      payloadData.id = scopeId;
    }

    postToBroker({
      type: 'Genesys.ComposableDesktop.SET_INTERACTION',
      data: payloadData
    });
  }

  function broadcastInteraction(interactionId) {
    const id = interactionId || state.config.interactionId;
    log('Broadcast', `Diffusione Interaction ID "${id}" a tutti gli scope (Default, Scope-1, Scope-2)...`, null, 'out');
    setInteraction('default', null, id);
    setTimeout(() => setInteraction('embedded', 'scope-1', id), 80);
    setTimeout(() => setInteraction('embedded', 'scope-2', id), 160);
  }

  function setLocale(localeCode) {
    if (!validateRequiredConfig(['componentId'])) return;

    postToBroker({
      type: 'Genesys.ComposableDesktop.SET_LOCALE',
      data: {
        componentId: state.config.componentId,
        contextId: generateUuid().substring(0, 8),
        locale: localeCode || state.config.locale
      }
    });
  }

  // =========================================================================
  // SIMULAZIONE WORKFLOW CRM
  // =========================================================================

  function simulateIncomingCall() {
    const mockNames = ['Mario Rossi', 'Laura Bianchi', 'Giuseppe Verdi', 'Elena Neri', 'Marco Moretti'];
    const mockQueues = ['Supporto Clienti IT', 'Helpdesk Tier 2', 'Ufficio Commerciale', 'Post-Vendita'];
    const randomName = mockNames[Math.floor(Math.random() * mockNames.length)];
    const randomQueue = mockQueues[Math.floor(Math.random() * mockQueues.length)];
    const randomNumber = '+39 02 ' + Math.floor(1000000 + Math.random() * 9000000);
    const newInteractionId = generateUuid();

    // Aggiorna UI CRM
    dom.crmCallStatus.textContent = 'Chiamata in corso (Connected)';
    dom.crmCallStatus.style.color = 'var(--success-dark)';
    dom.crmCallerName.textContent = randomName;
    dom.crmCallerNumber.textContent = randomNumber;
    dom.crmQueueName.textContent = randomQueue;
    dom.crmInteractionId.textContent = newInteractionId;

    // Aggiorna campo di configurazione
    state.config.interactionId = newInteractionId;
    dom.interactionIdInput.value = newInteractionId;
    saveConfig();

    log('CRM Demo', `Simulazione chiamata ricevuta: ${randomName} (${randomNumber}) su ${randomQueue}. Diffusione interazione...`, {
      interactionId: newInteractionId,
      customer: randomName,
      queue: randomQueue
    }, 'in');

    // Aggiorna stato agente su Occupato (Interacting)
    setAgentPresence('BUSY', false);

    // Invia a Copilot (default) e Scripter (scope-1)
    broadcastInteraction(newInteractionId);
  }

  function simulateWrapUp() {
    dom.crmCallStatus.textContent = 'Post-Chiamata (After Call Work)';
    dom.crmCallStatus.style.color = '#d97706';

    // Aggiorna stato agente su ACW
    setAgentPresence('BREAK', false);

    log('CRM Demo', 'Chiamata terminata. Attivazione gadget ACW su scope-2...', null, 'out');
    setInteraction('embedded', 'scope-2', state.config.interactionId);
    highlightGadget('gadgetAcwCard');
  }

  // =========================================================================
  // GESTIONE STATO AGENTE & PRESENZA (PRESENCE & ROUTING STATUS)
  // =========================================================================

  const PRESENCE_CONFIG = {
    'AVAILABLE': { label: 'Disponibile (Available)', type: 'online' },
    'ON_QUEUE': { label: 'In Coda (On Queue)', type: 'online' },
    'BUSY': { label: 'Occupato (Busy)', type: 'offline' },
    'BREAK': { label: 'In Pausa (Break)', type: 'warning' },
    'MEAL': { label: 'Pausa Pranzo (Meal)', type: 'warning' },
    'AWAY': { label: 'Assente (Away)', type: 'warning' },
    'OFFLINE': { label: 'Disconnesso (Offline)', type: 'offline' }
  };

  function setAgentPresence(statusCode, isExplicitCall) {
    const config = PRESENCE_CONFIG[statusCode] || { label: statusCode, type: 'warning' };
    updateStatusPill(dom.agentPresencePill, dom.agentPresenceText, config.label, config.type);

    if (dom.agentPresenceSelect) {
      dom.agentPresenceSelect.value = statusCode;
    }

    log('Agent Presence', `Stato agente impostato su: ${config.label}`, {
      status: statusCode,
      timestamp: new Date().toISOString()
    }, 'in');

    const token = dom.agentAuthTokenInput ? dom.agentAuthTokenInput.value.trim() : '';
    if (token && isExplicitCall) {
      syncPresenceWithGenesysApi(statusCode, token);
    }
  }

  function syncPresenceWithGenesysApi(statusCode, token) {
    const region = state.config.region;
    const apiUrl = `https://api.${region}`;

    log('API', `Invio richiesta aggiornamento presenza verso Genesys Cloud (${region})...`, null, 'out');

    const routingStatus = statusCode === 'ON_QUEUE' ? 'ON_QUEUE' : 'OFF_QUEUE';
    fetch(`${apiUrl}/api/v2/users/me/routingstatus`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: routingStatus })
    })
    .then(res => res.json())
    .then(data => {
      log('API Response', `Routing status aggiornato su Genesys Cloud`, data, 'in');
    })
    .catch(err => {
      log('API Error', `Errore aggiornamento routing status: ${err.message}`, null, 'err');
    });
  }

  function fetchLiveAgentPresence() {
    const token = dom.agentAuthTokenInput ? dom.agentAuthTokenInput.value.trim() : '';
    if (!token) {
      log('Warning', 'Inserire un Bearer Token per interrogare le Platform API live.', null, 'warn');
      alert('Inserire un Bearer Token valido nel campo "Token OAuth / Bearer"');
      return;
    }

    const region = state.config.region;
    const apiUrl = `https://api.${region}`;

    log('API', `Interrogazione presenza utente da ${apiUrl}/api/v2/users/me/presences/purecloud...`, null, 'out');

    fetch(`${apiUrl}/api/v2/users/me/presences/purecloud`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
    .then(res => res.json())
    .then(data => {
      log('API Response', `Presenza corrente ricevuta da Genesys Cloud`, data, 'in');
      if (data && data.presenceDefinition && data.presenceDefinition.systemPresence) {
        setAgentPresence(data.presenceDefinition.systemPresence.toUpperCase(), false);
      }
    })
    .catch(err => {
      log('API Error', `Errore lettura presenza: ${err.message}`, null, 'err');
    });
  }

  // =========================================================================
  // HELPER LOGS & UI
  // =========================================================================

  function updateStatusPill(pillEl, textEl, label, statusType) {
    if (!pillEl || !textEl) return;
    pillEl.className = 'status-pill status-' + statusType;
    textEl.textContent = label;
  }

  function resetStatusIndicators() {
    state.isBrokerReady = false;
    state.isAuthenticated = false;
    state.isRegistered = false;
    state.webSocketConnected = false;

    updateStatusPill(dom.brokerStatusPill, dom.brokerStatusText, 'In attesa...', 'warning');
    updateStatusPill(dom.authStatusPill, dom.authStatusText, 'In attesa...', 'warning');
    updateStatusPill(dom.wsStatusPill, dom.wsStatusText, 'In attesa...', 'warning');
    updateStatusPill(dom.regStatusPill, dom.regStatusText, 'Non registrato', 'warning');
  }

  function highlightGadget(cardId) {
    const card = document.getElementById(cardId);
    if (!card) return;
    card.classList.add('highlight');
    setTimeout(() => card.classList.remove('highlight'), 1200);
  }

  function validateRequiredConfig(fields) {
    const missing = [];
    fields.forEach(f => {
      if (!state.config[f]) missing.push(f);
    });

    if (missing.length > 0) {
      log('Validation', `⚠️ Campi obbligatori mancanti: ${missing.join(', ')}`, null, 'warn');
      return false;
    }
    return true;
  }

  function generateUuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  function log(type, message, details, direction) {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('it-IT') + '.' + String(now.getMilliseconds()).padStart(3, '0');

    const entry = {
      id: Date.now() + Math.random(),
      time: timeStr,
      type: type,
      message: message,
      details: details,
      dir: direction || 'in'
    };

    state.logs.push(entry);
    appendLogToDom(entry);
  }

  function appendLogToDom(entry) {
    if (!dom.logsTerminal) return;

    // Controllo filtro
    if (state.activeLogsFilter === 'in' && entry.dir !== 'in') return;
    if (state.activeLogsFilter === 'out' && entry.dir !== 'out') return;
    if (state.activeLogsFilter === 'err' && entry.dir !== 'err' && entry.dir !== 'warn') return;

    const div = document.createElement('div');
    div.className = `log-entry log-${entry.dir}`;

    const dirBadge = entry.dir === 'in' ? '<span class="log-direction in">IN ◀</span>' :
                     entry.dir === 'out' ? '<span class="log-direction out">OUT ▶</span>' :
                     entry.dir === 'err' ? '<span class="log-direction in" style="color:#ef4444">ERR ✖</span>' :
                     '<span class="log-direction in" style="color:#f59e0b">WARN ⚠</span>';

    let jsonHtml = '';
    if (entry.details) {
      try {
        jsonHtml = `<div class="log-payload">${escapeHtml(JSON.stringify(entry.details, null, 2))}</div>`;
      } catch (e) {
        jsonHtml = `<div class="log-payload">${escapeHtml(String(entry.details))}</div>`;
      }
    }

    div.innerHTML = `
      <div>
        <span class="log-time">${entry.time}</span>
        ${dirBadge}
        <span class="log-type">${escapeHtml(entry.type)}</span> - 
        <span>${escapeHtml(entry.message)}</span>
      </div>
      ${jsonHtml}
    `;

    dom.logsTerminal.appendChild(div);

    if (dom.autoScrollCheckbox && dom.autoScrollCheckbox.checked) {
      dom.logsTerminal.scrollTop = dom.logsTerminal.scrollHeight;
    }
  }

  function renderLogs() {
    if (!dom.logsTerminal) return;
    dom.logsTerminal.innerHTML = '';
    state.logs.forEach(entry => appendLogToDom(entry));
  }

  function escapeHtml(str) {
    if (typeof str !== 'string') return str;
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Esponi per eventuale debug da console DevTools
  window.ComposableDesktopController = {
    state: state,
    getStatus: getStatus,
    register: registerComponent,
    setInteraction: setInteraction,
    setLocale: setLocale,
    broadcastInteraction: broadcastInteraction,
    simulateIncomingCall: simulateIncomingCall,
    simulateWrapUp: simulateWrapUp
  };

})();
