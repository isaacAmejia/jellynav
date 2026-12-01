(() => {
  'use strict';

  const VERSION = 'v1';
  const LONG_PRESS_REFRESH_MS = 900;
  const LONG_PRESS_HOME_MS = 900;

  try {
    window.__JF_LIBRARY_TEST_CLEANUP__?.();
  } catch (e) {
    console.warn('[JellyNav] Previous cleanup failed:', e);
  }

  try {
    window.__JELLYFIN_TV_REMOTE__?.cleanup?.();
  } catch (e) {
    console.warn('[JellyNav] Previous remote cleanup failed:', e);
  }

  // ============================================================
  // STATE
  // ============================================================

  let rows = [];
  let rowIndex = 0;
  let cardIndex = 0;
  const rowNavigationMemory = new Map();

  let zone = 'library';
  let mediaControlIndex = 0;

  let headerTargets = [];
  let headerIndex = 0;
  let headerFocusIdentity = null;

  let focusRing = null;
  let injectedStyle = null;
  let playerLaunchShield = null;
  let playerLaunchShieldTimer = null;

  let globalObserver = null;
  let mediaObserver = null;
  let mediaObserverRoot = null;

  let playerObserver = null;
  let playerObserverRoot = null;
  let playerUpNextObserver = null;
  let playerUpNextObserverRoot = null;

  let rebuildTimer = null;
  let contextRefreshTimer = null;
  let mediaBarTimer = null;
  let playerWakeTimer = null;
  let observerMaintenanceTimer = null;
  let postHeaderTimer = null;

  let lastLocationKey = location.href;

  let extContext = null;
  let extRoot = null;
  let extTargets = [];
  let extIndex = 0;

  let selectMode = null;
  let nativeEditingControl = null;
  let detailFocusRoot = null;
  let detailPrimaryPending = true;
  let detailObserver = null;
  let detailObserverRoot = null;
  let pauseScreenObserver = null;
  let pauseScreenObserverRoot = null;

  let playerLane = 'bottom';
  let playerBottomIndex = 0;
  let playerTopIndex = 0;
  let playerActionIndex = 0;
  let playerScrubDirection = null;
  let playerScrubStartedAt = 0;
  let playerScrubRepeats = 0;
  let playerScrubPreviewPercent = null;
  let playerScrubPreviewTimer = null;
  let playerScrubSlider = null;

  let keyboardRoot = null;
  let keyPressCount = 0;      // real key presses, used to tell whether the user moved on
  let searchResultsTimer = null;
  let keyboardInput = null;
  let keyboardFormContext = false;
  let keyboardValue = '';
  let keyboardLiveSearch = false;
  let keyboardSearchTimer = null;
  let keyboardRow = 0;
  let keyboardColumn = 0;

  let enterHeld = false;
  let enterLongTriggered = false;
  let enterLongTimer = null;

  let backHeld = false;
  let backLongTriggered = false;
  let backLongTimer = null;
  let backPressStartedAt = 0;
  let backRepeatSeen = false;

  let focusRevealToken = 0;
  let focusArrivalAnimation = null;
  let lastFocusMetrics = null;
  let focusTarget = null;
  let focusTrackingFrame = null;
  let focusTrackingRect = '';
  let focusTrackingTime = 0;
  let markedCard = null;        // card carrying the jellynav-selected class
  let focusIdleTimer = null;     // tracking sleeps between checks while the selection is still
  let focusStillFrames = 0;
  let focusVisibilityTick = 0;

  let homeRowSettleToken = 0;
  let homeMediaSettleToken = 0;
  let universalHomeToken = 0;
  let universalHomeTimer = null;
  let backFocusRestoreToken = 0;
  let homeRowsDirty = true;
  let homeRowsObserver = null;
  let homeRowsObserverRoot = null;
  let pendingHomeDown = null;
  let homeDownTimer = null;
  let homeOrigin = null;
  let homeReturnPending = false;
  let homeReturnTimer = null;
  let homeReturnToken = 0;

  let watchlistRow = 0;
  let watchlistCol = 0;
  let watchlistPendingRestore = null;
  let watchlistActionFocus = null;
  let watchlistRowsCacheRoot = null;
  let watchlistRowsCache = [];
  let watchlistRowsDirty = true;
  let parentMainTabKey = 'home';
  let watchlistReturnTabKey = 'home';

  // Native Jellyfin library / drawer state
  let drawerStyle = null;
  let drawerIndex = 0;

  let nativeLibraryRoot = null;
  let nativeLibraryDirty = true;
  let nativeLibraryRows = [];
  let nativeLibraryRow = 0;
  let nativeLibraryCol = 0;
  let nativeLibraryControlsCache = [];
  let nativeLibraryControlIndex = 0;
  let nativeAlphaTargetsCache = [];
  let nativeAlphaIndex = 0;
  let nativeAlphaReturnRow = 0;
  let nativeAlphaReturnCol = 0;
  let nativeSectionTitleTarget = null;
  let nativeSectionReturnRow = 0;

  // ============================================================
  // GENERIC HELPERS
  // ============================================================

  function visible(el) {
    if (
      !el ||
      !(el instanceof Element) ||
      !el.isConnected
    ) {
      return false;
    }

    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();

    return (
      !el.closest('[hidden],[inert],[aria-hidden="true"]') &&
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      Number(style.opacity || 1) > 0 &&
      rect.width > 2 &&
      rect.height > 2
    );
  }

  function uniqueVisible(elements) {
    const seen = new Set();

    return (elements || []).filter(el => {
      if (
        !el ||
        seen.has(el) ||
        !visible(el)
      ) {
        return false;
      }

      seen.add(el);

      return true;
    });
  }

  function consume(event) {
    event.preventDefault?.();
    event.stopPropagation?.();
    event.stopImmediatePropagation?.();
  }

  function click(el) {
    if (
      !el ||
      !el.isConnected
    ) {
      return false;
    }

    try {
      el.focus?.({
        preventScroll: true
      });
    } catch (_) {
      try {
        el.focus?.();
      } catch (_) {}
    }

    try {
      el.click();

      return true;
    } catch (error) {
      console.warn(
        '[JellyNav] Click failed:',
        error
      );

      return false;
    }
  }

  function removePlayerLaunchShield() {
    clearTimeout(
      playerLaunchShieldTimer
    );

    playerLaunchShieldTimer =
      null;

    playerLaunchShield
      ?.remove();

    playerLaunchShield =
      null;
  }

  function showPlayerLaunchShield() {
    hideFocus();

    if (
      !playerLaunchShield ||
      !playerLaunchShield.isConnected
    ) {
      playerLaunchShield =
        document.createElement(
          'div'
        );

      playerLaunchShield.id =
        '__jf_tv_player_launch_shield__';

      Object.assign(
        playerLaunchShield.style,
        {
          position:
            'fixed',
          inset:
            '0',
          background:
            '#000',
          zIndex:
            '999',
          pointerEvents:
            'none'
        }
      );

      document.body.appendChild(
        playerLaunchShield
      );
    }

    clearTimeout(
      playerLaunchShieldTimer
    );

    const settle =
      attempt => {
        const playerContainer =
          document.querySelector(
            '.videoPlayerContainer.videoPlayerContainer-onTop'
          );

        /*
         * Jellyfin's fullscreen HTML player uses z-index 1000. The launch
         * shield sits at 999, so once that player layer is established it
         * safely covers the old page and the temporary shield can disappear.
         */
        if (
          playerContainer &&
          playerContainer.isConnected
        ) {
          removePlayerLaunchShield();

          return;
        }

        if (
          attempt < 80 &&
          (
            /#\/video(?:$|\?)/.test(
              location.hash
            ) ||
            document.querySelector(
              '#videoOsdPage,.videoPlayerContainer'
            )
          )
        ) {
          playerLaunchShieldTimer =
            setTimeout(
              () =>
                settle(
                  attempt + 1
                ),
              100
            );

          return;
        }

        /*
         * If playback never mounts or the user backs out during startup,
         * never leave a black layer stranded over Jellyfin.
         */
        removePlayerLaunchShield();
      };

    playerLaunchShieldTimer =
      setTimeout(
        () =>
          settle(0),
        50
      );
  }

  function sortVisual(
    elements
  ) {
    const list =
      [...(
        elements ||
        []
      )];

    if (
      list.length <
      2
    ) {
      return list;
    }

    const metrics =
      new Map();

    for (const el of list) {
      metrics.set(
        el,
        el.getBoundingClientRect()
      );
    }

    return list.sort(
      (
        a,
        b
      ) => {
        const ar =
          metrics.get(a);

        const br =
          metrics.get(b);

        const tolerance =
          Math.max(
            24,
            Math.min(
              ar.height,
              br.height
            ) * 0.45
          );

        if (
          Math.abs(
            ar.top -
            br.top
          ) <=
          tolerance
        ) {
          return (
            ar.left -
            br.left
          );
        }

        return (
          ar.top -
          br.top
        );
      }
    );
  }

  function textOf(el) {
    return [
      el?.className,
      el?.getAttribute?.('title'),
      el?.getAttribute?.('aria-label'),
      el?.innerText,
      el?.textContent
    ]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // ============================================================
  // LONG HOLD OK = REFRESH
  // ============================================================

  function refreshJellyfin() {
    hideFocus();

    window.location.reload();
  }

  function startEnterHold(event) {
    if (
      event.repeat ||
      enterHeld
    ) {
      consume(event);

      return;
    }

    consume(event);

    enterHeld = true;
    enterLongTriggered = false;

    clearTimeout(
      enterLongTimer
    );

    enterLongTimer =
      setTimeout(
        () => {
          if (!enterHeld) {
            return;
          }

          enterLongTriggered = true;

          refreshJellyfin();
        },
        LONG_PRESS_REFRESH_MS
      );
  }

  function makeSyntheticEnterEvent() {
    return {
      key: 'Enter',

      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      repeat: false,

      target:
        document.activeElement ||
        document.body,

      preventDefault() {},
      stopPropagation() {},
      stopImmediatePropagation() {}
    };
  }

  function finishEnterHold(event) {
    if (!enterHeld) {
      return;
    }

    consume(event);

    clearTimeout(
      enterLongTimer
    );

    const wasLong =
      enterLongTriggered;

    enterHeld = false;
    enterLongTriggered = false;

    if (!wasLong) {
      handleNavigationKeyDown(
        makeSyntheticEnterEvent()
      );
    }
  }


  function isBackKey(key) {
    return [
      'Escape',
      'BrowserBack',
      'GoBack'
    ].includes(
      key
    );
  }

  function visibleHomeTabButton() {
    // SeerrFin can reorder tabs. The Home panel identifies its real index.
    const panel = document.querySelector('#homeTab');
    const index = panel?.getAttribute('data-index');
    const tabs = [
      ...document.querySelectorAll(
        '.emby-tab-button'
      )
    ].filter(
      el => {
        if (
          !visible(el) ||
          el.hasAttribute(
            'data-seerrfin-tab'
          )
        ) {
          return false;
        }

        const rect =
          el.getBoundingClientRect();

        return (
          rect.top >=
            -5 &&
          rect.top <
            135
        );
      }
    );
    return tabs.find(el => index != null && el.getAttribute('data-index') === index) ||
      tabs.find(el => /^home$/i.test((el.textContent || el.getAttribute('aria-label') || '').trim())) ||
      tabs.find(el => index == null && el.getAttribute('data-index') === '0') || null;
  }

  function settleUniversalHome() {
    const token = ++universalHomeToken;
    clearTimeout(universalHomeTimer);
    clearTimeout(rebuildTimer);
    clearTimeout(contextRefreshTimer);
    clearTimeout(postHeaderTimer);
    clearTimeout(playerWakeTimer);
    homeMediaSettleToken++;
    homeRowSettleToken++;
    if (keyboardRoot) closeKeyboard();
    resetTransientNavigationState('route-reset');
    clearNativeLibraryState();

    let navigated = false;
    const closing = new WeakSet();
    const retry = attempt => {
      if (token !== universalHomeToken) return;
      universalHomeTimer = null;
      const later = () => {
        if (attempt < 50) {
          universalHomeTimer = setTimeout(() => retry(attempt + 1), 120);
        }
      };
      // Close one layer at a time through its owner, before changing routes.
      const watchlist =
        watchlistLayer();

      if (watchlist) {
        if (!closing.has(watchlist.root)) {
          closing.add(
            watchlist.root
          );

          closeWatchlistLayer(
            watchlist
          );
        }

        later();
        return;
      }

      const overlay = playerActionSheet() || nativeDialog() || requestFormRoot() ||
        seerrInfoModal() || enhancedInfoModal();
      if (overlay) {
        if (!closing.has(overlay)) {
          closing.add(overlay);
          if (!closeModal(overlay) && !closePlayerActionSheet(overlay)) {
            const command = new CustomEvent('command', {
              detail: { command: 'back' }, bubbles: true, cancelable: true
            });
            if (overlay.dispatchEvent(command) && overlay.getAttribute('data-history') === 'true') {
              window.history.back();
            }
          }
        }
        later();
        return;
      }
      const pauseScreen = enhancedPauseScreen();
      if (pauseScreen) dismissEnhancedPauseScreen(pauseScreen);
      if (drawerOpen()) {
        const drawer = mainDrawer();
        if (drawer && !closing.has(drawer)) {
          closing.add(drawer);
          closeDrawer();
        }
        later();
        return;
      }
      const player = playerPage();
      if (!navigated && player) {
        if (!closing.has(player)) {
          closing.add(player);
          exitPlayer(false);
        }
        later();
        return;
      }
      if (!navigated) {
        navigated = true;
        // Drop plugin deep links even when already on a Home route.
        if (location.hash !== '#/home') location.hash = '#/home';
      } else if (location.hash !== '#/home') {
        // A deliberate route change after Home began cancels late focus work.
        universalHomeToken++;
        return;
      }

      const homePanel = document.querySelector('#homeTab');
      const homePage = homePanel?.closest('.page') || document.querySelector('#indexPage');
      if (!homePage || !visible(homePage)) {
        later();
        return;
      }
      const tab = visibleHomeTabButton();
      if (tab && (seerrPageRoot() || seerrGridRoot() ||
        !tab.classList.contains('emby-tab-button-active'))) {
        const gridBack = seerrGridRoot()?.querySelector('[data-grid-nav="back"]');
        if (gridBack && visible(gridBack) && !closing.has(gridBack)) {
          closing.add(gridBack);
          click(gridBack);
        }
        if (!closing.has(tab)) {
          closing.add(tab);
          click(tab);
        }
      }
      if ((homePanel && !visible(homePanel)) || detailRoot() || searchPageRoot() ||
        nativeLibraryPageRoot() || seerrPageRoot() || seerrGridRoot()) {
        later();
        return;
      }
      rebuildHeaderTargets();
      rebuildRows();
      if (!getMediaControls().length && !rows.length && !headerTargets.length) {
        later();
        return;
      }
      // Readiness is based on the mounted Home DOM, rather than which stale
      // context happened to claim the route during its transition.
      resetTransientNavigationState('route-reset');
      clearNativeLibraryState();
      disconnectPlayerObserver();
      beginHomePreferredFocus();
      maintainScopedObservers();
    };
    retry(0);
  }

  function goUniversalHome() {
    homeOrigin = null;
    homeReturnPending = false;
    homeReturnToken++;
    clearTimeout(homeReturnTimer);
    hideFocus();
    removePlayerLaunchShield();
    settleUniversalHome();
  }

  function startBackHold(event) {
    if (
      event.repeat ||
      backHeld
    ) {
      consume(event);

      if (
        backHeld &&
        event.repeat
      ) {
        backRepeatSeen =
          true;

        if (
          watchlistLayer() &&
          !backLongTriggered &&
          Date.now() -
            backPressStartedAt >=
            LONG_PRESS_HOME_MS
        ) {
          backLongTriggered =
            true;

          goUniversalHome();
        }
      }

      return;
    }

    consume(event);

    backHeld =
      true;

    backLongTriggered =
      false;

    backPressStartedAt =
      Date.now();

    backRepeatSeen =
      false;

    clearTimeout(
      backLongTimer
    );

    backLongTimer =
      setTimeout(
        () => {
          if (!backHeld) {
            return;
          }

          /*
           * On Watchlist, require evidence that Back is genuinely being held.
           * Some CEC/remapped remotes deliver a delayed keyup for a tap; using
           * elapsed time alone made those taps look like long presses and sent
           * the user Home. A real hold emits repeating keydown events.
           */
          if (
            watchlistLayer() &&
            !backRepeatSeen
          ) {
            return;
          }

          backLongTriggered =
            true;

          goUniversalHome();
        },
        LONG_PRESS_HOME_MS
      );
  }

  function makeSyntheticBackEvent(
    key
  ) {
    return {
      key:
        key ||
        'Escape',

      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      repeat: false,

      target:
        document.activeElement ||
        document.body,

      preventDefault() {},
      stopPropagation() {},
      stopImmediatePropagation() {}
    };
  }

  function finishBackHold(
    event
  ) {
    if (!backHeld) {
      return;
    }

    consume(event);

    clearTimeout(
      backLongTimer
    );

    const wasLong =
      backLongTriggered;

    const key =
      event.key;

    backHeld = false;
    backLongTriggered = false;
    backPressStartedAt = 0;
    backRepeatSeen = false;

    if (!wasLong) {
      handleNavigationKeyDown(
        makeSyntheticBackEvent(
          key
        )
      );
    }
  }

  // ============================================================
  // STYLES
  // ============================================================

  function installStyles() {
    if (
      injectedStyle?.isConnected
    ) {
      return;
    }

    injectedStyle =
      document.createElement(
        'style'
      );

    injectedStyle.id =
      '__jf_tv_remote_styles__';

    injectedStyle.textContent = `
      /* JellyNav snaps: turn off Jellyfin's smooth scrolling for remote moves. */
      html, body, .smoothScrollX, .smoothScrollY, .scrollX, .scrollY, .emby-scroller {
        scroll-behavior: auto !important;
      }

      /*
       * Desktop rows with scroll buttons are moved by Jellyfin with a CSS
       * slide (50-270 ms), even for instant moves. The highlight was drawn at
       * the start of that slide and then followed it: two moves per press.
       * Rows move in one step instead, so the highlight lands once.
       */
      .scrollSlider,
      .emby-scroller .scrollSlider {
        transition: none !important;
      }

      /* The selected poster is a little brighter, on top of the glow. */
      .card.jellynav-selected .cardImageContainer {
        filter: brightness(1.15);
      }

      /*
       * Posters that scroll into view appear at once instead of fading in over
       * half a second after the move. The fade still runs (for 1 ms) so
       * Jellyfin's clean-up when it ends keeps working.
       */
      .lazy-image-fadein,
      .lazy-image-fadein-fast {
        animation-duration: 1ms !important;
      }

      #__jf_tv_keyboard__ {
        position: fixed;
        inset: 0;
        z-index: 2147483645;

        display: flex;
        align-items: flex-end;
        justify-content: center;

        padding: 2.2rem;

        background:
          linear-gradient(
            to bottom,
            rgba(0,0,0,.25),
            rgba(0,0,0,.88)
          );

        box-sizing: border-box;
      }

      #__jf_tv_keyboard__ .jfTvKeyboardPanel {
        width: min(1050px, 94vw);

        padding:
          1.4rem
          1.6rem
          1.6rem;

        background:
          rgba(20,20,20,.98);

        border-radius: 18px;

        box-shadow:
          0
          20px
          60px
          rgba(0,0,0,.7);

        box-sizing: border-box;
      }

      #__jf_tv_keyboard__ .jfTvKeyboardPreview {
        min-height: 58px;
        margin-bottom: 1rem;

        padding:
          .8rem
          1rem;

        display: flex;
        align-items: center;

        overflow: hidden;

        font-size: 1.45rem;

        color: #fff;

        background:
          rgba(255,255,255,.08);

        border-radius: 10px;

        box-sizing: border-box;

        white-space: nowrap;
        text-overflow: ellipsis;
      }

      #__jf_tv_keyboard__ .jfTvKeyboardRow {
        display: flex;
        justify-content: center;

        gap: .55rem;
        margin: .55rem 0;
      }

      #__jf_tv_keyboard__ button {
        min-width: 66px;
        height: 56px;

        padding: 0 .8rem;

        border: 0;
        border-radius: 9px;

        background:
          rgba(255,255,255,.12);

        color: #fff;

        font-size: 1.15rem;
        font-weight: 600;
      }

      #__jf_tv_keyboard__ button[data-wide="true"] {
        min-width: 145px;
      }

      #__jf_tv_keyboard__ button[data-space="true"] {
        flex: 1 1 auto;
        max-width: 470px;
      }

      #jws3-overlay .jws3-progress-row {
        border-radius: 12px;
      }

      #jws3-overlay .jfTvWatchlistActionFocus {
        outline: 3px solid rgba(255,255,255,.98) !important;
        outline-offset: 2px;
        border-radius: 9px;
      }
    `;

    document.head.appendChild(
      injectedStyle
    );
  }

  function installDrawerStyles() {
    if (drawerStyle?.isConnected) {
      return;
    }

    drawerStyle =
      document.createElement('style');

    drawerStyle.id =
      '__jf_tv_drawer_styles__';

    drawerStyle.textContent = `
      /*
       * JellyPi TV drawer: keep only Media libraries, Dashboard, and
       * Jellyfin Enhanced's Requests and Calendar pages (sidebar or
       * Plugin Pages delivery).
       */
      .mainDrawer .mainDrawer-scrollContainer
      > *:not(.libraryMenuOptions):not(.adminMenuOptions):not(.jellyfinEnhancedSection):not(.pluginMenuOptions) {
        display: none !important;
      }

      .mainDrawer .jellyfinEnhancedSection
      > *:not(.je-nav-downloads-item):not(.je-nav-calendar-item) {
        display: none !important;
      }

      .mainDrawer .pluginMenuOptions
      > *:not([data-itemid="Jellyfin.Plugin.JellyfinEnhanced.DownloadsPage"]):not([data-itemid="Jellyfin.Plugin.JellyfinEnhanced.CalendarPage"]) {
        display: none !important;
      }

      .mainDrawer .adminMenuOptions
      > .navMenuOption:not([data-itemid="dashboard"]):not(.lnkManageServer[href="#/dashboard"]) {
        display: none !important;
      }
    `;

    document.head.appendChild(
      drawerStyle
    );
  }

  // ============================================================
  // FOCUS RING
  // ============================================================

  function createFocusRing() {
    if (
      focusRing?.isConnected
    ) {
      return;
    }

    focusRing =
      document.createElement(
        'div'
      );

    focusRing.id =
      '__jf_library_focus_ring__';

    Object.assign(
      focusRing.style,
      {
        position:
          'fixed',

        /*
         * IMPORTANT:
         *
         * The ring is moved with translate3d(), so its origin
         * must explicitly be viewport coordinate 0,0.
         */
        left:
          '0px',

        top:
          '0px',

        zIndex:
          '2147483647',

        pointerEvents:
          'none',

        // A soft glow rather than a hard outline.
        // Bright edge plus glow: clearly visible, still soft.
        border:
          '2px solid rgba(255,255,255,.88)',

        borderRadius:
          '10px',

        boxSizing:
          'border-box',

        display:
          'none',

        opacity:
          '0',

        boxShadow:
          '0 0 12px 3px rgba(255,255,255,.6),' +
          '0 0 34px 10px rgba(255,255,255,.26)',

        // The ring snaps: no fade or movement animation.
        transition:
          'none',

        willChange:
          'transform'
      }
    );

    document.body.appendChild(
      focusRing
    );
  }

  function hideFocus() {
    focusRevealToken += 1;
    markSelectedCard(null);
    focusTarget = null;
    if (focusTrackingFrame !== null) cancelAnimationFrame(focusTrackingFrame);
    focusTrackingFrame = null;
    clearTimeout(focusIdleTimer);
    focusIdleTimer = null;
    focusTrackingRect = '';

    if (watchlistActionFocus) {
      watchlistActionFocus.classList.remove(
        'jfTvWatchlistActionFocus'
      );
      watchlistActionFocus = null;
    }

    if (focusArrivalAnimation) {
      try {
        focusArrivalAnimation.cancel();
      } catch (_) {}

      focusArrivalAnimation =
        null;
    }

    lastFocusMetrics =
      null;

    if (focusRing) {
      focusRing.style.opacity =
        '0';

      focusRing.style.display =
        'none';
    }
  }

  function focusMetrics(el) {
    const sourceRect =
      el.getBoundingClientRect();

    /*
     * SeerrFin's Movies / Shows toggle buttons sit in a control row whose
     * layout box extends upward into the Discover heading. The visible control
     * is the text line at the bottom of that box, so anchor JellyNav's ring to
     * the bottom instead of centering it in the oversized layout rectangle.
     */
    const isDiscoverMode =
      el.matches?.(
        '[data-discover-type]'
      );

    let rect =
      sourceRect;

    if (isDiscoverMode) {
      /*
       * Use the rendered text itself as the visual target. SeerrFin's button
       * box is intentionally much larger than the word, which made any
       * button-rect based ring overlap the Discover heading.
       */
      try {
        const range =
          document.createRange();

        range.selectNodeContents(
          el
        );

        const textRect =
          range.getBoundingClientRect();

        if (
          textRect.width >
            0 &&
          textRect.height >
            0
        ) {
          const paddingX =
            2;

          const paddingY =
            1;

          rect = {
            left:
              textRect.left -
              paddingX,

            top:
              textRect.top -
              paddingY,

            width:
              textRect.width +
              paddingX * 2,

            height:
              textRect.height +
              paddingY * 2
          };
        }
      } catch (_) {}
    }

    const isCard =
      !!el.closest(
        '.card'
      ) ||
      el.classList.contains(
        'cardImageContainer'
      ) ||
      !!el.closest(
        '.cardImageContainer'
      );

    const isListMedia =
      !!el.closest(
        '.listItem[data-type="Episode"]'
      );

    const expand =
      isDiscoverMode
        ? 0
        :
      isCard
        ? 1 // hug the poster so the glow comes from its edge, with no dark gap
        :
      isListMedia
        ? 3
        :
          2;

    const computed =
      getComputedStyle(el);

    const rawRadius =
      parseFloat(
        computed.borderTopLeftRadius
      ) ||
      0;

    const radius =
      Math.max(
        rawRadius +
          (
            isCard
              ? 1
              : 3
          ),

        6
      );

    return {
      left:
        rect.left -
        expand,

      top:
        rect.top -
        expand,

      width:
        rect.width +
        expand * 2,

      height:
        rect.height +
        expand * 2,

      radius
    };
  }

  function focusDistance(
    fromMetrics,
    toMetrics
  ) {
    if (
      !fromMetrics ||
      !toMetrics
    ) {
      return 0;
    }

    const fromX =
      fromMetrics.left +
      fromMetrics.width / 2;

    const fromY =
      fromMetrics.top +
      fromMetrics.height / 2;

    const toX =
      toMetrics.left +
      toMetrics.width / 2;

    const toY =
      toMetrics.top +
      toMetrics.height / 2;

    return Math.hypot(
      toX - fromX,
      toY - fromY
    );
  }

  function shouldAnimateFarFocus(
    fromMetrics,
    toMetrics
  ) {
    if (
      !fromMetrics ||
      !toMetrics ||
      window.matchMedia?.(
        '(prefers-reduced-motion: reduce)'
      )?.matches
    ) {
      return false;
    }

    return (
      focusDistance(
        fromMetrics,
        toMetrics
      ) >= 240
    );
  }

  // Far jumps snap like every other move (no fade-in).
  function animateFarFocusArrival(
    token
  ) {
    if (
      !focusRing ||
      token !== focusRevealToken
    ) {
      return;
    }

    focusRing.style.opacity =
      '1';
  }


  // Track the selected element, not a rectangle captured during page loading.
  // A single geometry read per frame also catches CSS transforms and sibling
  // layout shifts, which ResizeObserver on the target alone cannot detect.
  // No DOM writes occur while stationary. Hidden focus stops the loop entirely.
  /*
   * While the selection moves, the ring is checked every frame. After about a
   * second without movement it is checked four times a second instead, so an
   * idle menu (or video playback with the controls up) doesn't run layout
   * reads 60 times a second. Keys, scrolling, resizing and page changes wake
   * it immediately (wakeFocusTracking).
   */
  function trackFocus(timestamp) {
    focusTrackingFrame = null;
    const el = focusTarget;
    if (!el || !focusRing) return;
    if (timestamp - focusTrackingTime >= 16) {
      focusTrackingTime = timestamp;
      const rect = el.isConnected ? el.getBoundingClientRect() : null;
      const key = rect ? [rect.left, rect.top, rect.width, rect.height].join(':') : '';
      const moved = key !== focusTrackingRect || focusRing.style.display === 'none';
      // Same geometry: the full style-based visibility check runs every 8th check.
      const shown = !!rect && (!moved && (++focusVisibilityTick % 8 !== 0) ? true : visible(el));
      if (shown) {
        if (moved) {
          const metrics = focusMetrics(el);
          focusRing.style.width = `${Math.round(metrics.width)}px`;
          focusRing.style.height = `${Math.round(metrics.height)}px`;
          focusRing.style.borderRadius = `${Math.round(metrics.radius)}px`;
          focusRing.style.transform = `translate3d(${Math.round(metrics.left)}px, ${Math.round(metrics.top)}px, 0)`;
          focusRing.style.display = 'block';
          focusRing.style.opacity = '1';
          focusRing.style.visibility = el.closest?.('.jellynav-own-highlight') ? 'hidden' : 'visible';
          lastFocusMetrics = metrics;
          focusTrackingRect = key;
          focusStillFrames = 0;
        } else {
          focusStillFrames++;
        }
      } else {
        focusRing.style.display = 'none';
        focusTrackingRect = '';
        focusStillFrames = 0;
        // Existing scoped observers rebuild targets when a control is replaced.
        // Do not clear logical focus for a temporarily hidden loading control.
      }
    }
    if (focusStillFrames > 60) {
      focusIdleTimer = setTimeout(() => {
        focusIdleTimer = null;
        if (focusTrackingFrame === null && focusTarget) focusTrackingFrame = requestAnimationFrame(trackFocus);
      }, 250);
      return;
    }
    focusTrackingFrame = requestAnimationFrame(trackFocus);
  }

  function wakeFocusTracking() {
    if (!focusTarget) return;
    focusStillFrames = 0;
    if (focusIdleTimer !== null) {
      clearTimeout(focusIdleTimer);
      focusIdleTimer = null;
    }
    if (focusTrackingFrame === null) focusTrackingFrame = requestAnimationFrame(trackFocus);
  }

  /*
   * The selected card carries the class "jellynav-selected", so page scripts
   * can style it. A page can draw its own highlight instead of JellyNav's ring
   * by putting "jellynav-own-highlight" on a container (the Top 10 rows do this
   * so the glow sits behind their rank numbers).
   */
  function markSelectedCard(card) {
    if (markedCard === card) return;
    markedCard?.classList.remove('jellynav-selected');
    markedCard = card || null;
    markedCard?.classList.add('jellynav-selected');
  }

  function showFocusElement(el) {
    if (!el) {
      hideFocus();
      return;
    }

    markSelectedCard(el.closest?.('.card') || null);

    // Keep jellynav:select listeners in step with every highlight, including
    // the first card selected when a page loads.
    const highlightedCard = el.closest?.('.card');
    if (!highlightedCard) {
      announceLeave();
    } else if (highlightedCard !== lastAnnounced) {
      announceSelection(highlightedCard, null, null);
    }

    /*
     * SeerrFin's Discover toggles can retain the browser/theme focus outline
     * after JellyNav has moved its own ring elsewhere. Clear that native focus
     * only when leaving one of those controls.
     */
    if (
      focusTarget &&
      focusTarget !==
        el &&
      focusTarget.matches?.(
        '[data-discover-type]'
      )
    ) {
      try {
        focusTarget.blur();
      } catch (_) {}
    }

    createFocusRing();
    focusRevealToken++;

    if (focusArrivalAnimation) {
      try {
        focusArrivalAnimation.cancel();
      } catch (_) {}

      focusArrivalAnimation =
        null;
    }

    if (
      focusTarget !==
      el
    ) {
      focusTrackingRect =
        '';
    }

    focusTarget =
      el;

    /*
     * Put the ring on the new selection synchronously. Waiting until the next
     * animation frame made rapid D-pad changes repeatedly hide/reset the ring,
     * which could leave a valid selection temporarily invisible.
     */
    if (
      el.isConnected &&
      visible(
        el
      )
    ) {
      const rect =
        el.getBoundingClientRect();

      const metrics =
        focusMetrics(
          el
        );

      focusRing.style.width =
        `${Math.round(
          metrics.width
        )}px`;

      focusRing.style.height =
        `${Math.round(
          metrics.height
        )}px`;

      focusRing.style.borderRadius =
        `${Math.round(
          metrics.radius
        )}px`;

      focusRing.style.transform =
        `translate3d(${Math.round(
          metrics.left
        )}px, ${Math.round(
          metrics.top
        )}px, 0)`;

      focusRing.style.display =
        'block';

      focusRing.style.opacity =
        '1';

      focusRing.style.visibility =
        el.closest?.('.jellynav-own-highlight') ? 'hidden' : 'visible';

      lastFocusMetrics =
        metrics;

      focusTrackingRect =
        [
          rect.left,
          rect.top,
          rect.width,
          rect.height
        ].join(
          ':'
        );
    } else {
      focusRing.style.display =
        'none';
    }

    focusTrackingTime =
      -Infinity;

    wakeFocusTracking();
  }

  function showFocus(card) {
    if (!card) {
      return;
    }

    showFocusElement(
      card.querySelector(
        '.cardImageContainer'
      ) ||
      card
    );
  }

  // ============================================================
  // SCROLLING
  // ============================================================

  /*
   * Rows and the page snap straight to their new position: no slide. Set
   * SLIDE_MS above 0 to bring back a short slide (e.g. 170) that a new press
   * retargets from where it is.
   */
  const SLIDE_MS = 0;
  const slideStates = { left: new WeakMap(), top: new WeakMap() };
  const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  function jumpScroll(el, axis, value) {
    try {
      el.scrollTo(axis === 'left' ? { left: value, behavior: 'instant' } : { top: value, behavior: 'instant' });
    } catch (_) {
      if (axis === 'left') el.scrollLeft = value;
      else el.scrollTop = value;
    }
  }

  function fastScroll(el, axis, target) {
    const states = slideStates[axis];
    const running = states.get(el);
    if (running) cancelAnimationFrame(running.frame);
    states.delete(el);

    const max = axis === 'left'
      ? el.scrollWidth - el.clientWidth
      : el.scrollHeight - el.clientHeight;
    const to = Math.max(0, Math.min(Math.round(target), Math.max(0, max)));
    const from = axis === 'left' ? el.scrollLeft : el.scrollTop;
    if (Math.abs(to - from) < 1) return;
    if (SLIDE_MS <= 0 || reducedMotionQuery?.matches) {
      jumpScroll(el, axis, to);
      return;
    }

    const state = { frame: 0, start: performance.now() };
    const step = now => {
      const t = Math.min(1, Math.max(0, now - state.start) / SLIDE_MS);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out
      jumpScroll(el, axis, from + (to - from) * eased);
      if (t < 1) {
        state.frame = requestAnimationFrame(step);
      } else {
        states.delete(el);
      }
    };
    state.frame = requestAnimationFrame(step);
    states.set(el, state);
  }

  function isNativeRowScroller(el) {
    if (!el || el.scrollWidth <= el.clientWidth) return false;
    const overflow = getComputedStyle(el).overflowX;
    return overflow === 'auto' || overflow === 'scroll';
  }

  function nearestScrollableAncestor(
    el,
    root
  ) {
    let node =
      el?.parentElement;

    while (
      node &&
      node !==
        root?.parentElement
    ) {
      const style =
        getComputedStyle(node);

      if (
        node.scrollHeight >
          node.clientHeight +
          2 &&
        (
          style.overflowY ===
            'auto' ||
          style.overflowY ===
            'scroll'
        )
      ) {
        return node;
      }

      if (
        node === root
      ) {
        break;
      }

      node =
        node.parentElement;
    }

    return null;
  }

  function scrollModalTarget(
    el,
    root
  ) {
    if (
      !el ||
      !root
    ) {
      return;
    }

    let scroller =
      nearestScrollableAncestor(
        el,
        root
      );

    if (!scroller) {
      scroller = [
        root.querySelector?.(
          '.modal-container'
        ),

        root.querySelector?.(
          '.modal-content'
        ),

        root.querySelector?.(
          '.bst-modal-content'
        ),

        root.querySelector?.(
          '.bst-popout-content'
        ),

        root
      ]
        .filter(Boolean)
        .find(
          candidate =>
            candidate.scrollHeight >
            candidate.clientHeight +
            2
        );
    }

    // Settings and plugin pages that scroll as a whole. (Dialogs keep their old behavior.)
    if (
      !scroller &&
      extContext === 'settings' &&
      document.scrollingElement &&
      document.scrollingElement.scrollHeight > innerHeight + 2
    ) {
      scroller = document.scrollingElement;
    }

    if (!scroller) {
      return;
    }

    const elementRect =
      el.getBoundingClientRect();

    // When the whole page scrolls, compare with the visible screen (below the
    // fixed header), not with the full page height: otherwise nothing below
    // the fold was ever scrolled into view.
    const pageScroller =
      scroller === document.scrollingElement ||
      scroller === document.documentElement ||
      scroller === document.body;

    const scrollerRect = pageScroller
      ? { top: pinAnchorTop() - Math.round(innerHeight * 0.025), bottom: innerHeight }
      : scroller.getBoundingClientRect();

    const padding =
      55;

    if (
      elementRect.top <
      scrollerRect.top +
        padding
    ) {
      scroller.scrollTop +=
        elementRect.top -
        (
          scrollerRect.top +
          padding
        );
    } else if (
      elementRect.bottom >
      scrollerRect.bottom -
        padding
    ) {
      scroller.scrollTop +=
        elementRect.bottom -
        (
          scrollerRect.bottom -
          padding
        );
    }
  }

  function scrollSeerrGridTarget(
    el,
    root
  ) {
    if (
      !el ||
      !root
    ) {
      return;
    }

    const isTopChrome =
      el.matches(
        '[data-grid-nav="back"],' +
        '.emby-tab-button,' +
        '.mainDrawerButton,' +
        '.headerHomeButton,' +
        '.headerBackButton,' +
        '.headerSearchButton'
      );

    if (
      isTopChrome
    ) {
      let node =
        root.parentElement;

      while (
        node &&
        node !==
          document.body
      ) {
        if (
          node.scrollHeight >
          node.clientHeight +
          2
        ) {
          node.scrollTop =
            0;
        }

        node =
          node.parentElement;
      }

      if (
        document.scrollingElement
      ) {
        document.scrollingElement
          .scrollTop =
          0;
      }

      document.documentElement
        .scrollTop =
        0;

      document.body
        .scrollTop =
        0;

      return;
    }

    /*
     * Unlike a popup, a SeerrFin browse grid lives in the normal Jellyfin
     * page. Let the browser reveal the selected card/Load More through the
     * page's real scrolling ancestors instead of limiting the search to
     * descendants of the grid root.
     */
    const rect =
      el.getBoundingClientRect();

    if (
      rect.top >=
        125 &&
      rect.bottom <=
        innerHeight -
        90
    ) {
      return;
    }

    try {
      el.scrollIntoView({
        behavior:
          'instant',

        block:
          'center',

        inline:
          'nearest'
      });
    } catch (_) {
      el.scrollIntoView(
        false
      );
    }
  }

  function detailHorizontalRow(
    target
  ) {
    const container =
      target?.closest?.(
        '.itemsContainer.scrollSlider'
      );

    if (!container) {
      return null;
    }

    const scroller =
      container.closest(
        '.emby-scroller'
      );

    if (!scroller) {
      return null;
    }

    const cards =
      [
        ...container.children
      ].filter(
        card =>
          card.classList?.contains(
            'card'
          ) &&
          visible(
            card
          )
      );

    if (
      !cards.includes(
        target
      )
    ) {
      return null;
    }

    return {
      container,
      scroller,
      section:
        container.closest(
          '.verticalSection'
        ),
      cards
    };
  }

  function detailHorizontalNeighbor(
    direction
  ) {
    const current =
      extTargets[
        extIndex
      ];

    const row =
      detailHorizontalRow(
        current
      );

    if (
      !row ||
      ![
        'left',
        'right'
      ].includes(
        direction
      )
    ) {
      return null;
    }

    const index =
      row.cards.indexOf(
        current
      );

    if (
      index <
      0
    ) {
      return null;
    }

    const nextIndex =
      index +
      (
        direction ===
          'right'
          ? 1
          : -1
      );

    if (
      nextIndex <
        0 ||
      nextIndex >=
        row.cards.length
    ) {
      return {
        row,
        target:
          null
      };
    }

    return {
      row,
      target:
        row.cards[
          nextIndex
        ]
    };
  }

  function scrollDetailTarget(
    el,
    direction = null
  ) {
    if (!el) {
      return;
    }

    if (
      el.matches(
        '.headerBackButton,' +
        '.headerHomeButton,' +
        '.mainDrawerButton,' +
        '.headerSearchButton,' +
        '.headerCastButton,' +
        '.headerUserButton,' +
        '.headerUserButtonRound,' +
        '.emby-tab-button'
      ) ||
      /^back$/i.test(
        el.getAttribute(
          'aria-label'
        ) ||
        ''
      )
    ) {
      if (
        document.scrollingElement
      ) {
        document.scrollingElement
          .scrollTop =
          0;
      }

      document.documentElement
        .scrollTop =
        0;

      document.body
        .scrollTop =
        0;

      detailRoot()?.scrollTo?.({
        top:
          0,

        behavior:
          'instant'
      });

      return;
    }

    const detailRow =
      detailHorizontalRow(
        el
      );

    if (detailRow) {
      /*
       * Details media rows are real Jellyfin carousels. Vertically reveal the
       * row viewport itself, never the card: card.scrollIntoView() can move a
       * horizontal carousel behind our back. JellyNav alone owns X movement.
       */
      try {
        detailRow.scroller.scrollIntoView({
          behavior:
            'instant',

          block:
            'nearest',

          inline:
            'nearest'
        });
      } catch (_) {}

      revealCardHorizontally(
        detailRow,
        el,
        direction
      );

      return;
    }

    const rect =
      el.getBoundingClientRect();

    if (
      rect.top >=
        120 &&
      rect.bottom <=
        innerHeight -
        110
    ) {
      return;
    }

    try {
      el.scrollIntoView({
        behavior:
          'instant',

        block:
          'center',

        inline:
          'nearest'
      });
    } catch (_) {
      el.scrollIntoView(
        false
      );
    }
  }

  function scrollSearchToTop(
    input,
    root = null
  ) {
    if (!input) {
      return;
    }

    const page =
      root ||
      input.closest(
        '.page'
      ) ||
      document.body;

    let node =
      input.parentElement;

    while (node) {
      if (
        node.scrollHeight >
        node.clientHeight +
        2
      ) {
        node.scrollTop =
          0;
      }

      if (
        node === page ||
        node ===
          document.body
      ) {
        break;
      }

      node =
        node.parentElement;
    }

    if (
      page &&
      'scrollTop' in page
    ) {
      page.scrollTop =
        0;
    }

    if (
      document.scrollingElement
    ) {
      document.scrollingElement
        .scrollTop =
        0;
    }

    document.documentElement
      .scrollTop =
      0;

    document.body
      .scrollTop =
      0;

    /*
     * The ring goes back to the search box two frames later, unless the
     * selection has moved on by then (for example onto results that arrived
     * meanwhile); otherwise it was pulled back to the box.
     */
    requestAnimationFrame(
      () => {
        if (zone !== 'search') return;
        try {
          input.scrollIntoView({
            behavior:
              'instant',

            block:
              'start',

            inline:
              'nearest'
          });
        } catch (_) {}

        requestAnimationFrame(
          () => {
            if (zone !== 'search') return;
            showFocusElement(
              input
            );
          }
        );
      }
    );
  }

  // ============================================================
  // HEADER
  // ============================================================

  function isAllowedHeaderControl(
    el
  ) {
    if (!el) {
      return false;
    }
    if (el.closest('.seerrfin-discover-panel,.seerrfin-filter-host')) return false;

    if (
      el.matches(
        '[aria-controls="app-user-menu"],' +
        '.mainDrawerButton,' +
        '.headerHomeButton,' +
        '.headerBackButton,' +
        '.headerCastButton,' +
        '.headerSearchButton,' +
        '.headerUserButton,' +
        '.headerUserButtonRound,' +
        '.emby-tab-button'
      )
    ) {
      return true;
    }

    const aria =
      (
        el.getAttribute(
          'aria-label'
        ) ||
        ''
      ).trim();

    const title =
      (
        el.getAttribute(
          'title'
        ) ||
        ''
      ).trim();

    return (
      /^back$/i.test(
        aria
      ) ||
      /^back$/i.test(
        title
      )
    );
  }

  function activePanelTabTarget() {
    const activePanels =
      [
        ...document.querySelectorAll(
          '.tabContent.pageTabContent.is-active'
        )
      ]
        .filter(
          panel =>
            panel.isConnected &&
            visible(
              panel
            )
        )
        .reverse();

    for (
      const panel of
      activePanels
    ) {
      const index =
        panel.getAttribute(
          'data-index'
        );

      if (
        index == null
      ) {
        continue;
      }

      const target =
        headerTargets.find(
          candidate =>
            candidate.matches?.(
              '.emby-tab-button'
            ) &&
            candidate.getAttribute(
              'data-index'
            ) ===
              index
        );

      if (target) {
        return target;
      }
    }

    return null;
  }

  function selectedIndexTabTarget() {
    const tabSets =
      [
        ...document.querySelectorAll(
          '[is="emby-tabs"]'
        )
      ];

    for (
      const tabs of
      tabSets
    ) {
      let index =
        null;

      try {
        if (
          typeof tabs.selectedIndex ===
          'function'
        ) {
          index =
            tabs.selectedIndex();
        } else if (
          Number.isFinite(
            tabs.selectedTabIndex
          )
        ) {
          index =
            tabs.selectedTabIndex;
        }
      } catch (_) {}

      if (
        !Number.isFinite(
          Number(
            index
          )
        )
      ) {
        continue;
      }

      const target =
        headerTargets.find(
          candidate =>
            candidate.matches?.(
              '.emby-tab-button'
            ) &&
            Number(
              candidate.getAttribute(
                'data-index'
              )
            ) ===
              Number(
                index
              )
        );

      if (target) {
        return target;
      }
    }

    return null;
  }

  function preferredActiveHeaderTarget() {
    return (
      activePanelTabTarget() ||
      headerTargets.find(
        target =>
          target.getAttribute?.(
            'aria-selected'
          ) ===
            'true'
      ) ||
      selectedIndexTabTarget() ||
      headerTargets.find(
        target =>
          target.classList?.contains(
            'emby-tab-button-active'
          )
      ) ||
      null
    );
  }

  function activateNativeInjectedTab(
    target
  ) {
    if (
      !target?.id?.startsWith(
        'je-native-tab-btn-'
      )
    ) {
      return false;
    }

    const id =
      target.id.replace(
        'je-native-tab-btn-',
        ''
      );

    const panelId =
      'je-native-tab-panel-' +
      id;

    /*
     * Jellyfin Enhanced and SeerrFin both participate in this shared tab bar.
     * A real click is the one path both plugins already cooperate on:
     *
     * - SeerrFin records #/home?tab=N for external tabs.
     * - Jellyfin's emby-tabs handler selects the clicked button.
     * - SeerrFin's beforetabchange handler activates the panel with that index.
     * - Jellyfin Enhanced sees its Requests panel become active and mounts it.
     *
     * Driving JE through ?jeTab= while a real Enter is in flight can trigger
     * JE's recent-user-input guard and leave Discover active until a second
     * press. Do not use that deep-link path for D-pad activation.
     */
    const panel =
      document.getElementById(
        panelId
      );

    /*
     * If a previous race left Requests visually active while its panel is not,
     * Jellyfin would treat another click on the same active button as a no-op.
     * Clear only that stale button state before issuing the real click.
     */
    if (
      !panel?.classList.contains(
        'is-active'
      ) &&
      target.classList.contains(
        'emby-tab-button-active'
      )
    ) {
      target.classList.remove(
        'emby-tab-button-active'
      );

      if (
        target.getAttribute(
          'aria-selected'
        ) ===
          'true'
      ) {
        target.setAttribute(
          'aria-selected',
          'false'
        );
      }
    }

    click(
      target
    );

    const settle =
      attempt => {
        const liveTarget =
          document.getElementById(
            'je-native-tab-btn-' +
            id
          );

        const livePanel =
          document.getElementById(
            panelId
          );

        if (
          liveTarget &&
          livePanel?.classList.contains(
            'is-active'
          )
        ) {
          normalizeInjectedNativeTabVisualState(
            liveTarget
          );

          rebuildHeaderTargets();

          const index =
            headerTargets.indexOf(
              liveTarget
            );

          if (
            index >=
            0
          ) {
            headerIndex =
              index;
          }

          rememberHeaderFocus(
            liveTarget
          );

          rememberParentMainTab(
            liveTarget
          );

          zone =
            'header';

          showFocusElement(
            liveTarget
          );

          return;
        }

        /*
         * The shared tab bar can be rebuilt immediately after the click.
         * Retry the click once against the live replacement button, then only
         * observe. This is intentionally not selectedIndex(): the click path
         * is what keeps SeerrFin, Jellyfin and JE in agreement.
         */
        if (
          attempt ===
            2 &&
          liveTarget
        ) {
          if (
            liveTarget.classList.contains(
              'emby-tab-button-active'
            ) &&
            !livePanel?.classList.contains(
              'is-active'
            )
          ) {
            liveTarget.classList.remove(
              'emby-tab-button-active'
            );
          }

          click(
            liveTarget
          );
        }

        if (
          attempt <
          10
        ) {
          setTimeout(
            () =>
              settle(
                attempt + 1
              ),
            100
          );
        }
      };

    setTimeout(
      () =>
        settle(
          0
        ),
      80
    );

    return true;
  }

  function mainTabKey(
    target
  ) {
    if (!target) {
      return null;
    }

    if (
      target.id ===
        'jws3-home-tab'
    ) {
      return 'watchlist';
    }

    if (
      target.id ===
        'je-native-tab-btn-requests'
    ) {
      return 'requests';
    }

    const label =
      (
        target.textContent ||
        target.getAttribute?.(
          'aria-label'
        ) ||
        ''
      )
        .replace(
          /\s+/g,
          ' '
        )
        .trim()
        .toLowerCase();

    return [
      'home',
      'discover',
      'movies',
      'shows',
      'requests'
    ].includes(
      label
    )
      ? label
      : null;
  }

  function normalizeInjectedNativeTabVisualState(
    target
  ) {
    if (
      !target?.id?.startsWith(
        'je-native-tab-btn-'
      )
    ) {
      return false;
    }

    const index =
      target.getAttribute(
        'data-index'
      );

    if (
      index == null
    ) {
      return false;
    }

    const activePanel =
      [
        ...document.querySelectorAll(
          '.tabContent.pageTabContent.is-active'
        )
      ].find(
        panel =>
          panel.getAttribute(
            'data-index'
          ) ===
            index &&
          visible(
            panel
          )
      );

    const selected =
      selectedIndexTabTarget();

    if (
      !activePanel &&
      selected !==
        target
    ) {
      return false;
    }

    const tabSet =
      target.closest(
        '[is="emby-tabs"]'
      ) ||
      document.querySelector(
        '[is="emby-tabs"]'
      );

    const buttons =
      tabSet
        ? [
            ...tabSet.querySelectorAll(
              '.emby-tab-button'
            )
          ]
        : headerTargets.filter(
            button =>
              button.matches?.(
                '.emby-tab-button'
              )
          );

    for (
      const button of
      buttons
    ) {
      if (
        button ===
        target
      ) {
        button.classList.add(
          'emby-tab-button-active'
        );

        button.setAttribute(
          'aria-selected',
          'true'
        );
      } else {
        button.classList.remove(
          'emby-tab-button-active'
        );

        if (
          button.getAttribute(
            'aria-selected'
          ) ===
            'true'
        ) {
          button.setAttribute(
            'aria-selected',
            'false'
          );
        }
      }
    }

    return true;
  }

  function activeMainTabKey() {
    rebuildHeaderTargets();

    const preferred =
      preferredActiveHeaderTarget();

    const preferredKey =
      mainTabKey(
        preferred
      );

    if (preferredKey) {
      return preferredKey;
    }

    const active =
      headerTargets.find(
        target =>
          mainTabKey(
            target
          ) &&
          target.classList.contains(
            'emby-tab-button-active'
          )
      );

    return (
      mainTabKey(
        active
      ) ||
      null
    );
  }

  function currentMainTabKey() {
    return (
      activeMainTabKey() ||
      parentMainTabKey
    );
  }

  function rememberParentMainTab(
    target
  ) {
    const key =
      mainTabKey(
        target
      );

    if (key) {
      parentMainTabKey =
        key;
    }

    return key;
  }

  function mainTabTarget(
    key =
      parentMainTabKey
  ) {
    rebuildHeaderTargets();

    return (
      headerTargets.find(
        target =>
          mainTabKey(
            target
          ) === key
      ) ||
      null
    );
  }

  function focusMainTab(
    key =
      parentMainTabKey,
    activate =
      false
  ) {
    const target =
      mainTabTarget(
        key
      );

    if (!target) {
      return false;
    }

    const resolvedKey =
      mainTabKey(
        target
      );

    if (resolvedKey) {
      parentMainTabKey =
        resolvedKey;
    }

    const index =
      headerTargets.indexOf(
        target
      );

    if (index >= 0) {
      headerIndex =
        index;
    }

    zone =
      'header';

    if (activate) {
      click(
        target
      );

      settleAfterHeaderActivation(
        target
      );
    }

    showFocusElement(
      target
    );

    return true;
  }

  function rebuildHeaderTargets() {
    const previous = headerTargets[headerIndex];
    const metrics =
      new Map();

    const candidates = [
      ...document.querySelectorAll(
        '[aria-controls="app-user-menu"],' +
        '.mainDrawerButton,' +
        '.headerHomeButton,' +
        '.headerBackButton,' +
        '.emby-tab-button,' +
        '.headerCastButton,' +
        '.headerSearchButton,' +
        '.headerUserButton,' +
        '.headerUserButtonRound,' +
        'button[aria-label="Back" i],' +
        'button[title="Back" i]'
      )
    ].filter(
      el => {
        if (
          !visible(el) ||
          !isAllowedHeaderControl(
            el
          )
        ) {
          return false;
        }

        const rect =
          el.getBoundingClientRect();

        if (
          rect.top <
            -5 ||
          rect.top >=
            135
        ) {
          return false;
        }

        metrics.set(
          el,
          rect
        );

        return true;
      }
    );

    headerTargets =
      candidates.sort(
        (
          a,
          b
        ) =>
          metrics.get(a).left -
          metrics.get(b).left
      );

    if (
      !headerTargets.length
    ) {
      headerIndex =
        0;

      return;
    }

    const preserved = headerTargets.indexOf(previous);
    if (preserved >= 0) headerIndex = preserved;

    headerIndex =
      Math.max(
        0,
        Math.min(
          headerIndex,
          headerTargets.length -
          1
        )
      );
  }

  function findActiveHeaderIndex(
    rebuild = true
  ) {
    if (rebuild) {
      rebuildHeaderTargets();
    }

    const preferred =
      preferredActiveHeaderTarget();

    if (preferred) {
      const index =
        headerTargets.indexOf(
          preferred
        );

      if (
        index >=
        0
      ) {
        return index;
      }
    }

    return 0;
  }

  function headerIdentity(
    target
  ) {
    if (!target) {
      return null;
    }

    const seerrId =
      target.getAttribute?.(
        'data-seerrfin-tab'
      );

    if (seerrId) {
      return 'seerr:' +
        seerrId;
    }

    if (target.id) {
      return 'id:' +
        target.id;
    }

    const key =
      mainTabKey(
        target
      );

    return key
      ? 'main:' + key
      : null;
  }

  function rememberHeaderFocus(
    target
  ) {
    headerFocusIdentity =
      headerIdentity(
        target
      );

    return target;
  }

  function findRememberedHeaderTarget() {
    if (
      !headerFocusIdentity
    ) {
      return null;
    }

    return (
      headerTargets.find(
        target =>
          headerIdentity(
            target
          ) ===
            headerFocusIdentity
      ) ||
      null
    );
  }

  function enterHeader(
    preferActive = true
  ) {
    rebuildHeaderTargets();

    if (
      !headerTargets.length
    ) {
      return false;
    }

    if (
      preferActive
    ) {
      headerIndex =
        findActiveHeaderIndex(
          false
        );
    }

    zone =
      'header';

    const target =
      headerTargets[
        headerIndex
      ];

    rememberHeaderFocus(
      target
    );

    showFocusElement(
      target
    );

    return true;
  }

  function moveHeader(
    direction
  ) {
    rebuildHeaderTargets();

    if (
      !headerTargets.length
    ) {
      return;
    }

    headerIndex =
      direction ===
      'left'
        ?
          Math.max(
            0,
            headerIndex -
            1
          )
        :
          Math.min(
            headerTargets.length -
            1,
            headerIndex +
            1
          );

    const target =
      headerTargets[
        headerIndex
      ];

    rememberHeaderFocus(
      target
    );

    showFocusElement(
      target
    );
  }

  function resetTransientNavigationState(
    nextZone = 'route-reset'
  ) {
    cancelPendingHomeDown();
    nativeEditingControl = null;
    homeRowsDirty = true;
    zone =
      nextZone;

    extContext =
      null;

    extRoot =
      null;

    extTargets =
      [];

    extIndex =
      0;

    selectMode =
      null;

    rows =
      [];

    rowIndex =
      0;

    cardIndex =
      0;

    mediaControlIndex =
      0;

    homeMediaSettleToken++;
    homeRowSettleToken++;
    detailFocusRoot = null;
    detailPrimaryPending = true;
    hideFocus();
  }

  function settleAfterHeaderActivation(
    target
  ) {
    clearTimeout(
      postHeaderTimer
    );

    postHeaderTimer =
      setTimeout(
        () => {
          /*
           * A tab activation is a same-route content change in both
           * Jellyfin libraries and SeerrFin. Keep the selection on the
           * newly active tab. Content is entered only when Down is pressed.
           */
          if (
            target?.id ===
              'jws3-home-tab'
          ) {
            const settleWatchlist =
              () => {
                const layer =
                  watchlistLayer();

                if (layer) {
                  enterWatchlistLayer(
                    layer,
                    target
                  );
                } else {
                  scheduleContextRefresh(
                    80
                  );
                }
              };

            settleWatchlist();

            setTimeout(
              settleWatchlist,
              80
            );

            maintainScopedObservers();

            return;
          }

          if (
            target?.matches(
              '.emby-tab-button'
            )
          ) {
            rows = [];
            rowIndex = 0;
            cardIndex = 0;

            extContext = null;
            extRoot = null;
            extTargets = [];
            extIndex = 0;

            clearNativeLibraryState();

            rebuildHeaderTargets();

            const seerrId =
              target.getAttribute?.(
                'data-seerrfin-tab'
              );

            const requestedId =
              target.id?.startsWith(
                'je-native-tab-btn-'
              )
                ? target.id
                : null;

            const pinned =
              (
                seerrId
                  ? headerTargets.find(
                      candidate =>
                        candidate.getAttribute?.(
                          'data-seerrfin-tab'
                        ) ===
                          seerrId
                    )
                  : null
              ) ||
              (
                requestedId
                  ? headerTargets.find(
                      candidate =>
                        candidate.id ===
                          requestedId
                    )
                  : null
              );

            headerIndex =
              pinned
                ? headerTargets.indexOf(
                    pinned
                  )
                : findActiveHeaderIndex();

            zone =
              'header';

            const active =
              pinned ||
              headerTargets[
                headerIndex
              ];

            /*
             * Do not let a stale Discover/Home selectedIndex steal focus while
             * SeerrFin or JE is still mounting the requested tab. Their route
             * handlers own activation; JellyNav only keeps the user's selected
             * header target stable during that async transition.
             */
            if (
              !pinned
            ) {
              normalizeInjectedNativeTabVisualState(
                active
              );
            }

            rememberParentMainTab(
              active
            );

            if (active) {
              rememberHeaderFocus(
                active
              );

              showFocusElement(
                active
              );
            }

            maintainScopedObservers();
            return;
          }

          /* Opening the hamburger is also a same-route state change. */
          if (
            target?.matches(
              '.mainDrawerButton'
            )
          ) {
            resolveContext();
            return;
          }

          if (
            !keyboardRoot &&
            !requestFormRoot() &&
            !seerrInfoModal() &&
            !enhancedInfoModal()
          ) {
            resolveContext();
          }
        },
        160
      );
  }

  function activateSeerrFinHeaderTab(
    target
  ) {
    const id =
      target?.getAttribute?.(
        'data-seerrfin-tab'
      );

    if (!id) {
      return false;
    }

    /*
     * Route first. This is the known-good path that actually mounts Requests.
     * Do not call selectedIndex() ourselves while SeerrFin is rebuilding the
     * bar; doing that can select a stale slot and prevent Requests from opening.
     */
    const nextHash =
      '#/home?seerrfinTab=' +
      encodeURIComponent(
        id
      );

    if (
      location.hash !==
      nextHash
    ) {
      location.hash =
        nextHash;
    }

    /*
     * Once SeerrFin has rebuilt the requested button/panel, finish selection
     * with a normal button click. That lets SeerrFin's capture handler and
     * Jellyfin's emby-tabs handler run in their intended order, so the route,
     * active button and active panel converge on the same tab.
     */
    const settleSelection =
      attempt => {
        if (
          !location.hash.includes(
            'seerrfinTab=' +
            encodeURIComponent(
              id
            )
          )
        ) {
          return;
        }

        const liveTarget =
          [
            ...document.querySelectorAll(
              '.emby-tab-button[data-seerrfin-tab="' +
              CSS.escape(
                id
              ) +
              '"]'
            )
          ].find(
            visible
          );

        const panel =
          [
            ...document.querySelectorAll(
              '.tabContent[data-seerrfin-tab="' +
              CSS.escape(
                id
              ) +
              '"]'
            )
          ].find(
            candidate =>
              candidate.isConnected
          );

        if (
          liveTarget &&
          panel
        ) {
          const fullySelected =
            liveTarget.classList.contains(
              'emby-tab-button-active'
            ) &&
            panel.classList.contains(
              'is-active'
            );

          if (
            !fullySelected &&
            attempt ===
              0
          ) {
            click(
              liveTarget
            );
          }

          if (
            fullySelected ||
            (
              liveTarget.classList.contains(
                'emby-tab-button-active'
              ) &&
              visible(
                panel
              )
            )
          ) {
            rebuildHeaderTargets();

            const selectedTarget =
              headerTargets.find(
                candidate =>
                  candidate.getAttribute?.(
                    'data-seerrfin-tab'
                  ) ===
                    id
              );

            if (selectedTarget) {
              headerIndex =
                headerTargets.indexOf(
                  selectedTarget
                );

              rememberHeaderFocus(
                selectedTarget
              );

              rememberParentMainTab(
                selectedTarget
              );

              zone =
                'header';

              showFocusElement(
                selectedTarget
              );
            }

            return;
          }
        }

        if (
          attempt <
          12
        ) {
          setTimeout(
            () =>
              settleSelection(
                attempt + 1
              ),
            100
          );
        }
      };

    setTimeout(
      () =>
        settleSelection(
          0
        ),
      80
    );

    return true;
  }

  function activateHeader() {
    const target =
      headerTargets[
        headerIndex
      ];

    if (!target) {
      return;
    }

    if (
      target.id ===
        'jws3-home-tab'
    ) {
      const activeBeforeOpen =
        activeMainTabKey();

      if (
        activeBeforeOpen &&
        activeBeforeOpen !==
          'watchlist'
      ) {
        watchlistReturnTabKey =
          activeBeforeOpen;

        parentMainTabKey =
          activeBeforeOpen;
      } else if (
        parentMainTabKey &&
        parentMainTabKey !==
          'watchlist'
      ) {
        watchlistReturnTabKey =
          parentMainTabKey;
      }
    } else {
      const remembered =
        rememberParentMainTab(
          target
        );

      if (
        remembered &&
        remembered !==
          'watchlist'
      ) {
        watchlistReturnTabKey =
          remembered;
      }
    }

    rememberHeaderFocus(
      target
    );

    if (
      !activateSeerrFinHeaderTab(
        target
      ) &&
      !activateNativeInjectedTab(
        target
      )
    ) {
      click(
        target
      );
    }

    settleAfterHeaderActivation(
      target
    );
  }

  function headerDownDestination() {
    if (
      !headerTargets[
        headerIndex
      ]
    ) {
      return;
    }

    const search =
      searchPageRoot();

    if (search) {
      const input =
        searchInput();

      if (input) {
        zone =
          'search';

        scrollSearchToTop(
          input,
          search
        );

        return;
      }
    }

    const seerr =
      seerrPageRoot();

    if (seerr) {
      const activeKey =
        activeMainTabKey();

      if (
        activeKey &&
        activeKey !==
          'watchlist'
      ) {
        parentMainTabKey =
          activeKey;
      }
      /* Always enter the newly activated SeerrFin tab at row 0/card 0. */
      rowIndex = 0;
      cardIndex = 0;
      enterSeerrDiscovery();
      return;
    }

    const nativeLibrary =
      nativeLibraryPageRoot();

    if (nativeLibrary) {
      enterNativeLibrary(
        nativeLibrary,
        true
      );
      return;
    }

    if (
      getMediaControls()
        .length
    ) {
      enterMediaBar(
        false
      );

      return;
    }

    rebuildRows();

    if (
      rows.length
    ) {
      zone =
        'library';

      selectRow(
        0,
        0
      );
    }
  }

  // ============================================================
  // ROWS / CAROUSELS

  // ============================================================

  function buildRowsWithin(
    root = document
  ) {
    return [
      ...root.querySelectorAll(
        '.itemsContainer.scrollSlider'
      )
    ]
      .map(
        container => ({
          container,

          scroller:
            container.closest(
              '.emby-scroller'
            ),

          section:
            container.closest(
              '.verticalSection'
            ),

          cards: [
            ...container.children
          ].filter(
            card =>
              card.classList
                .contains(
                  'card'
                ) &&
              visible(card)
          )
        })
      )
      .filter(
        row =>
          row.cards.length &&
          visible(
            row.container
          )
      );
  }

  function rebuildRows() {
    const previousRow = rows[rowIndex];
    const previousCard = previousRow?.cards[cardIndex];
    rows =
      buildRowsWithin(
        document
      );

    // Async sections may be inserted before the selected row. Track DOM
    // identity instead of letting an unchanged numeric index select another row.
    const preservedRow = rows.findIndex(row => row.container === previousRow?.container);
    if (preservedRow >= 0) {
      rowIndex = preservedRow;
      const preservedCard = rows[rowIndex].cards.indexOf(previousCard);
      if (preservedCard >= 0) cardIndex = preservedCard;
    }

    if (
      !rows.length
    ) {
      rowIndex =
        0;

      cardIndex =
        0;

      return;
    }

    rowIndex =
      Math.max(
        0,
        Math.min(
          rowIndex,
          rows.length -
          1
        )
      );

    cardIndex =
      Math.max(
        0,
        Math.min(
          cardIndex,
          rows[
            rowIndex
          ].cards.length -
          1
        )
      );
  }

  function homeRowsRoot() {
    const panel = document.querySelector('#homeTab');
    if (panel && visible(panel)) return panel;
    const page = activeVisiblePage();
    return page?.matches('#indexPage,.homePage') && visible(page) ? page : null;
  }

  function refreshHomeRowsIfNeeded() {
    const current = rows[rowIndex];
    if (!homeRowsDirty && current?.container.isConnected &&
      current.cards[cardIndex]?.isConnected) return;
    rebuildRows();
    homeRowsDirty = false;
  }

  function ensureHomeRowsObserver() {
    const root = homeRowsRoot();
    if (root === homeRowsObserverRoot) return;
    homeRowsObserver?.disconnect();
    homeRowsObserverRoot = root;
    homeRowsDirty = true;
    homeRowsObserver = root ? new MutationObserver(() => {
      homeRowsDirty = true;
      scheduleContextRefresh();
    }) : null;
    homeRowsObserver?.observe(root, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'aria-hidden']
    });
  }

  function cancelPendingHomeDown() {
    clearTimeout(homeDownTimer);
    homeDownTimer = null;
    pendingHomeDown = null;
  }

  function pendingHomeAnchor(
    pending
  ) {
    if (
      !pending ||
      !rows.length
    ) {
      return null;
    }

    let anchor =
      rows.findIndex(
        row =>
          row.container ===
          pending.container
      );

    if (
      anchor >= 0
    ) {
      const row =
        rows[
          anchor
        ];

      let card =
        row.cards.find(
          candidate =>
            candidate ===
            pending.card
        );

      if (
        !card &&
        pending.key
      ) {
        card =
          row.cards.find(
            candidate =>
              homeCardKey(
                candidate
              ) ===
              pending.key
          );
      }

      if (card) {
        return {
          anchor,
          row,
          card
        };
      }
    }

    if (
      pending.key
    ) {
      const ordered =
        rows
          .map(
            (
              row,
              index
            ) => ({
              row,
              index
            })
          )
          .sort(
            (a, b) =>
              Math.abs(
                a.index -
                pending.rowIndex
              ) -
              Math.abs(
                b.index -
                pending.rowIndex
              )
          );

      for (
        const entry of
        ordered
      ) {
        const card =
          entry.row.cards.find(
            candidate =>
              homeCardKey(
                candidate
              ) ===
              pending.key
          );

        if (card) {
          return {
            anchor:
              entry.index,
            row:
              entry.row,
            card
          };
        }
      }
    }

    return null;
  }

  function revealMoreHomeContent(row) {
    const scroller = getVerticalScrollerForRow(row);
    if (!scroller) return;
    const height = scroller === document.scrollingElement ? innerHeight : scroller.clientHeight;
    const step = Math.max(180, Math.round(height * 0.7));
    // Native scrolling triggers the loader's IntersectionObserver/scroll
    // handler. Never call its fetch API or disable lazy loading.
    scroller.scrollTop = Math.min(
      Math.max(0, scroller.scrollHeight - height), scroller.scrollTop + step
    );
  }

  function resumePendingHomeDown() {
    const pending =
      pendingHomeDown;

    homeDownTimer =
      null;

    if (!pending) {
      return;
    }

    if (
      pending.href !==
        location.href ||
      zone !==
        'library'
    ) {
      cancelPendingHomeDown();
      return;
    }

    const liveRoot =
      homeRowsRoot();

    if (
      !liveRoot ||
      !liveRoot.isConnected
    ) {
      cancelPendingHomeDown();
      return;
    }

    /*
     * Jellyfin can replace the Home root while lazy sections mount. That is
     * still the same pending Down operation, so follow the new root instead
     * of treating DOM replacement as a cancellation.
     */
    pending.root =
      liveRoot;

    ensureHomeRowsObserver();
    refreshHomeRowsIfNeeded();

    const match =
      pendingHomeAnchor(
        pending
      );

    if (
      match
    ) {
      /*
       * If lazy loading rebuilt the row/card DOM, immediately retarget the
       * visible ring to the replacement instead of treating that as a cancel.
       */
      pending.container =
        match.row.container;

      pending.card =
        match.card;

      showFocus(
        match.card
      );

      if (
        match.anchor +
          1 <
        rows.length
      ) {
        cancelPendingHomeDown();

        selectVerticalRow(
          match.anchor +
            1
        );

        return;
      }
    }

    if (
      Date.now() >=
      pending.deadline
    ) {
      const fallback =
        match ||
        (
          rows.length
            ? {
                anchor:
                  Math.min(
                    pending.rowIndex,
                    rows.length -
                      1
                  ),

                row:
                  rows[
                    Math.min(
                      pending.rowIndex,
                      rows.length -
                        1
                    )
                  ]
              }
            : null
        );

      cancelPendingHomeDown();

      if (
        fallback?.row
          ?.cards.length
      ) {
        selectRow(
          fallback.anchor,
          Math.min(
            pending.col,
            fallback.row.cards.length -
              1
          )
        );
      }

      return;
    }

    /*
     * The initial native scroll already woke the lazy loader. Do not keep
     * scrolling on every poll; that can skip past sections while they mount.
     */
    homeDownTimer =
      setTimeout(
        resumePendingHomeDown,
        150
      );
  }

  function moveHomeDown() {
    refreshHomeRowsIfNeeded();

    if (
      pendingHomeDown
    ) {
      /*
       * Rapid Down means "keep going", not "cancel/restart the loader".
       * Extend the wait and reinforce the same native lazy-load scroll.
       */
      pendingHomeDown.deadline =
        Date.now() +
        6000;

      const match =
        pendingHomeAnchor(
          pendingHomeDown
        );

      if (
        match?.card
      ) {
        showFocus(
          match.card
        );
      }

      if (
        homeDownTimer ===
          null
      ) {
        homeDownTimer =
          setTimeout(
            resumePendingHomeDown,
            150
          );
      }

      return;
    }

    const row =
      rows[
        rowIndex
      ];

    if (!row) {
      return;
    }

    if (
      rowIndex +
        1 <
      rows.length
    ) {
      selectVerticalRow(
            rowIndex +
              1
          );

      return;
    }

    const root =
      homeRowsRoot();

    if (!root) {
      return;
    }

    const card =
      row.cards[
        cardIndex
      ];

    pendingHomeDown = {
      root,
      container:
        row.container,
      card,
      key:
        homeCardKey(
          card
        ),
      rowIndex,
      col:
        cardIndex,
      href:
        location.href,
      deadline:
        Date.now() +
        6000
    };

    /*
     * Keep the current selection visible while the next Home section mounts.
     */
    showFocus(
      card
    );

    revealMoreHomeContent(
      row
    );

    homeDownTimer =
      setTimeout(
        resumePendingHomeDown,
        150
      );
  }

  /*
   * Optional hook for pages that position rows/cards themselves.
   * window.JellyStream.navScroll(kind, element, { row, scroller, direction })
   * returns true when it handled the scroll.
   */
  /*
   * Tell page scripts which card is about to be selected, before the row
   * moves. Scripts that open cards (Top 10 expand, JellyStream) close the old
   * one here, so the row slides once against its final layout.
   * Listen with: document.addEventListener('jellynav:select', (e) => e.detail.card)
   */
  let lastAnnounced = null;
  function announceSelection(card, row, direction) {
    if (card === lastAnnounced && card.isConnected) {
      return;
    }
    lastAnnounced = card;
    try {
      document.dispatchEvent(new CustomEvent('jellynav:select', { detail: { card, row: row?.container || null, direction } }));
    } catch (_) {}
  }

  /*
   * Selection left the media rows (header, buttons, dialogs): tell listeners
   * with card: null so an opened card can close.
   */
  function announceLeave() {
    if (lastAnnounced === null) {
      return;
    }
    lastAnnounced = null;
    try {
      document.dispatchEvent(new CustomEvent('jellynav:select', { detail: { card: null, row: null, direction: null } }));
    } catch (_) {}
  }

  function externalNavScroll(kind, element, row, scroller = null, direction = null) {
    try {
      const hook = window.JellyStream?.navScroll;
      return typeof hook === 'function' && hook(kind, element, { row: row?.container || null, scroller, direction }) === true;
    } catch (_) {
      return false;
    }
  }

  function getVerticalScrollerForRow(
    row
  ) {
    if (!row) {
      return (
        document.scrollingElement
      );
    }

    const home =
      row.container.closest(
        '.homeSectionsContainer'
      );

    if (
      home &&
      home.scrollHeight >
        home.clientHeight
    ) {
      return home;
    }

    let node =
      row.container
        .parentElement;

    while (
      node &&
      node !==
        document.body
    ) {
      const style =
        getComputedStyle(node);

      if (
        node.scrollHeight >
          node.clientHeight &&
        (
          style.overflowY ===
            'auto' ||
          style.overflowY ===
            'scroll'
        )
      ) {
        return node;
      }

      node =
        node.parentElement;
    }

    return (
      document.scrollingElement
    );
  }

  /*
   * Pinned selection (Netflix-style): the selected row always settles at the
   * same height under the header, and the selected card at the row's left
   * edge. The rows and cards slide; the selection itself stays put.
   * The first row keeps the plain "stay visible" behavior so the Media Bar /
   * banner above it remains on screen.
   */
  function pinAnchorTop() {
    const header = document.querySelector('.skinHeader');
    let top = 0;
    if (header) {
      const style = getComputedStyle(header);
      const rect = header.getBoundingClientRect();
      if ((style.position === 'fixed' || style.position === 'sticky') && rect.height && rect.bottom > 0 && style.visibility !== 'hidden' && style.display !== 'none') {
        top = rect.bottom;
      }
    }
    return Math.max(top, 0) + Math.round(innerHeight * 0.025);
  }

  function pinRowVertically(row) {
    if (!row?.container || rows.indexOf(row) === 0) {
      return false;
    }
    const scroller = getVerticalScrollerForRow(row);
    if (!scroller) {
      return false;
    }
    const target = row.container.closest('.verticalSection, .homeSection, .js-section') || row.container;
    const settle = () => {
      const rect = target.getBoundingClientRect();
      const scrollerTop = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
      const anchor = Math.max(pinAnchorTop(), scrollerTop);
      const delta = rect.top - anchor;
      if (Math.abs(delta) > 1) {
        const top = Math.max(0, scroller.scrollTop + delta);
        fastScroll(scroller, 'top', top);
      }
    };
    settle();
    /*
     * Cards in the old/new row may still be animating (e.g. expanding focus
     * cards); once they finish, correct any small drift so every row lands on
     * exactly the same line.
     */
    clearTimeout(pinRowVertically.timer);
    pinRowVertically.timer = setTimeout(() => {
      if (rows[rowIndex] === row && target.isConnected) {
        settle();
      }
    }, SLIDE_MS + 230);
    return true;
  }

  function pinCardHorizontally(row, card, scroller) {
    const items = row?.container;
    if (!items || !card) {
      return false;
    }
    const first = row.cards?.[0];
    const current = rowScrollPosition(row);
    if (!first || !Number.isFinite(current)) {
      return false;
    }
    const viewportRect = scroller.getBoundingClientRect();
    // where the first card sits when the row is at the start = the pinned spot
    const inset = first.getBoundingClientRect().left - viewportRect.left + current;
    let delta = card.getBoundingClientRect().left - (viewportRect.left + inset);
    /*
     * Use layout positions (offsetLeft), not on-screen ones: rows whose
     * selected card opens wider (Top 10 expand, JellyStream) run slide
     * animations while this happens, and on-screen positions include them.
     * Works for uneven rows too (Top 10 rank numbers make every card a
     * different width).
     */
    const index = row.cards.indexOf(card);
    if (index >= 0) {
      delta = (card.offsetLeft - first.offsetLeft) - current;
    }
    if (Math.abs(delta) <= 1) {
      return true;
    }
    const native = typeof scroller.scrollToPosition !== 'function' && typeof scroller.scroller?.slideTo !== 'function';
    let max = native ? Math.max(0, scroller.scrollWidth - scroller.clientWidth) : Infinity;
    const position = Math.max(0, Math.min(current + delta, max));
    try {
      // Desktop layout rows scroll natively: slide them with the fast animation.
      if (isNativeRowScroller(scroller)) {
        fastScroll(scroller, 'left', position);
        return true;
      }
      if (typeof scroller.scrollToPosition === 'function') {
        scroller.scrollToPosition(position, true);
        return true;
      }
      if (typeof scroller.scroller?.slideTo === 'function') {
        scroller.scroller.slideTo(position, true);
        return true;
      }
      fastScroll(scroller, 'left', position);
      return true;
    } catch (_) {
      return setRowScrollPosition(row, position);
    }
  }

  function ensureRowVisible(
    row
  ) {
    if (!row) {
      return;
    }

    /*
     * Pages that pin rows themselves (JellyStream's streaming-service pages)
     * take over vertical alignment so the movement isn't applied twice.
     */
    if (externalNavScroll('row', row.container, row)) {
      return;
    }

    if (pinRowVertically(row)) {
      return;
    }

    const scroller =
      getVerticalScrollerForRow(
        row
      );

    if (!scroller) {
      return;
    }

    const rowRect =
      row.container
        .getBoundingClientRect();

    const scrollerRect =
      scroller ===
      document.scrollingElement
        ?
          {
            top:
              0,

            bottom:
              innerHeight
          }
        :
          scroller
            .getBoundingClientRect();

    const padding =
      90;

    if (
      rowRect.top <
      scrollerRect.top +
      padding
    ) {
      scroller.scrollTop +=
        rowRect.top -
        (
          scrollerRect.top +
          padding
        );
    }

    if (
      rowRect.bottom >
      scrollerRect.bottom -
      padding
    ) {
      scroller.scrollTop +=
        rowRect.bottom -
        (
          scrollerRect.bottom -
          padding
        );
    }
  }

  function getRowControls(
    row
  ) {
    return {
      left:
        row?.section
          ?.querySelector(
            'button[data-direction="left"]'
          ) ||
        null,

      right:
        row?.section
          ?.querySelector(
            'button[data-direction="right"]'
          ) ||
        null
    };
  }

  function cardVisibleInRow(
    row,
    card
  ) {
    const viewport =
      row?.scroller ||
      row?.container;

    if (
      !viewport ||
      !card
    ) {
      return false;
    }

    const viewportRect =
      viewport
        .getBoundingClientRect();

    const cardRect =
      card
        .getBoundingClientRect();

    return (
      cardRect.left >=
      viewportRect.left +
      8 &&
      cardRect.right <=
      viewportRect.right -
      8
    );
  }

  function horizontalScrollerForRow(
    row
  ) {
    /*
     * Only real Jellyfin/Seerr media carousels have an emby-scroller.
     * Logical control rows (Discover Movies / Shows / Settings) deliberately
     * return null so moving between their buttons cannot scroll the page.
     */
    const scroller =
      row?.scroller;

    return (
      scroller &&
      row?.container
        ?.classList
        ?.contains(
          'scrollSlider'
        )
    )
      ? scroller
      : null;
  }

  function revealCardHorizontally(
    row,
    card,
    direction = null
  ) {
    const scroller =
      horizontalScrollerForRow(
        row
      );

    if (
      !scroller ||
      !card
    ) {
      return false;
    }

    announceSelection(card, row, direction);

    if (externalNavScroll('card', card, row, scroller, direction)) {
      return true;
    }

    if (pinCardHorizontally(row, card, scroller)) {
      return true;
    }

    if (
      cardVisibleInRow(
        row,
        card
      )
    ) {
      return true;
    }

    const viewportRect =
      scroller
        .getBoundingClientRect();

    const cardRect =
      card
        .getBoundingClientRect();

    /*
     * One D-pad press owns one card. When that next/previous card crosses an
     * edge, align only that edge instead of centering the card. Jellyfin's
     * toStart/toEnd APIs work for both native-scroll and transform carousels.
     */
    const edge =
      direction ===
        'left' ||
      (
        direction !==
          'right' &&
        cardRect.left <
          viewportRect.left
      )
        ? 'start'
        : 'end';

    const method =
      edge ===
        'start'
        ? 'toStart'
        : 'toEnd';

    if (
      typeof scroller[
        method
      ] ===
      'function'
    ) {
      scroller[
        method
      ](
        card,
        true
      );

      return true;
    }

    if (
      typeof scroller.scroller?.[
        method
      ] ===
      'function'
    ) {
      scroller.scroller[
        method
      ](
        card,
        true
      );

      return true;
    }

    /*
     * Browser/non-custom-element fallback: reveal only the clipped edge.
     */
    let delta =
      0;

    if (
      cardRect.left <
      viewportRect.left +
        8
    ) {
      delta =
        cardRect.left -
        (
          viewportRect.left +
          8
        );
    } else if (
      cardRect.right >
      viewportRect.right -
        8
    ) {
      delta =
        cardRect.right -
        (
          viewportRect.right -
          8
        );
    }

    if (
      Math.abs(
        delta
      ) >
      1
    ) {
      scroller.scrollLeft +=
        delta;
    }

    return true;
  }

  function pageRow(
    row,
    direction
  ) {
    const button =
      getRowControls(
        row
      )[direction];

    if (
      !button ||
      button.disabled
    ) {
      return false;
    }

    button.click();

    return true;
  }

  function moveCardHorizontal(
    direction
  ) {
    const row =
      rows[
        rowIndex
      ];

    if (!row) {
      return;
    }

    const nextIndex =
      cardIndex +
      (
        direction ===
          'right'
          ? 1
          : -1
      );

    if (
      nextIndex <
      0 ||
      nextIndex >=
        row.cards.length
    ) {
      if (
        horizontalScrollerForRow(
          row
        )
      ) {
        pageRow(
          row,
          direction
        );
      }

      return;
    }

    cardIndex =
      nextIndex;

    const card =
      row.cards[
        cardIndex
      ];

    revealCardHorizontally(
      row,
      card,
      direction
    );

    showFocus(
      card
    );

    rememberRowNavigation(
      row,
      rowIndex,
      cardIndex
    );

    /*
     * Jellyfin may finish a carousel transform on the next frame. Re-target
     * the same card through the scroller API without touching page scroll.
     */
    requestAnimationFrame(
      () => {
        if (
          rows[
            rowIndex
          ] === row &&
          row.cards[
            cardIndex
          ] === card
        ) {
          revealCardHorizontally(
            row,
            card,
            direction
          );

          showFocus(
            card
          );

          rememberRowNavigation(
            row,
            rowIndex,
            cardIndex
          );
        }
      }
    );
  }

  function rowNavigationKey(
    row,
    index = rowIndex
  ) {
    if (!row) {
      return '';
    }

    const container =
      row.container;

    const section =
      row.section ||
      container?.closest?.(
        '.verticalSection'
      ) ||
      null;

    const title =
      (
        section?.querySelector?.(
          '.sectionTitle,' +
          '.sectionTitleText,' +
          'h2,' +
          'h3'
        )?.textContent ||
        ''
      )
        .replace(
          /\s+/g,
          ' '
        )
        .trim();

    const identity =
      section?.id ||
      container?.id ||
      section?.dataset?.section ||
      section?.dataset?.type ||
      container?.dataset?.section ||
      container?.dataset?.type ||
      title ||
      homeCardKey(
        row.cards?.[0]
      ) ||
      `row-${index}`;

    const route =
      `${location.pathname || ''}${(location.hash || '').split('?')[0]}`;

    return [
      route,
      parentMainTabKey ||
        '',
      identity
    ].join(
      '::'
    );
  }

  function rowScrollPosition(
    row
  ) {
    const scroller =
      horizontalScrollerForRow(
        row
      );

    if (!scroller) {
      return null;
    }

    try {
      if (
        typeof scroller.getScrollPosition ===
        'function'
      ) {
        const value =
          scroller.getScrollPosition();

        return Number.isFinite(
          value
        )
          ? value
          : null;
      }

      if (
        typeof scroller.scroller
          ?.getScrollPosition ===
        'function'
      ) {
        const value =
          scroller.scroller.getScrollPosition();

        return Number.isFinite(
          value
        )
          ? value
          : null;
      }
    } catch (_) {}

    return Number.isFinite(
      scroller.scrollLeft
    )
      ? scroller.scrollLeft
      : null;
  }

  function setRowScrollPosition(
    row,
    position
  ) {
    const scroller =
      horizontalScrollerForRow(
        row
      );

    if (
      !scroller ||
      !Number.isFinite(
        position
      )
    ) {
      return false;
    }

    try {
      if (
        typeof scroller.scrollToPosition ===
        'function'
      ) {
        scroller.scrollToPosition(
          position,
          true
        );

        return true;
      }

      if (
        typeof scroller.scroller
          ?.slideTo ===
        'function'
      ) {
        scroller.scroller.slideTo(
          position,
          true
        );

        return true;
      }

      scroller.scrollLeft =
        position;

      return true;
    } catch (_) {
      return false;
    }
  }

  function resetRowScrollPosition(
    row
  ) {
    const scroller =
      horizontalScrollerForRow(
        row
      );

    if (!scroller) {
      return false;
    }

    try {
      if (
        typeof scroller.scrollToBeginning ===
        'function'
      ) {
        scroller.scrollToBeginning();
        return true;
      }

      if (
        typeof scroller.scrollToPosition ===
        'function'
      ) {
        scroller.scrollToPosition(
          0,
          true
        );

        return true;
      }

      if (
        typeof scroller.scroller
          ?.slideTo ===
        'function'
      ) {
        scroller.scroller.slideTo(
          0,
          true
        );

        return true;
      }

      scroller.scrollLeft =
        0;

      return true;
    } catch (_) {
      return false;
    }
  }

  function rememberRowNavigation(
    row = rows[
      rowIndex
    ],
    index = rowIndex,
    column = cardIndex
  ) {
    if (
      !row?.cards?.length
    ) {
      return;
    }

    const key =
      rowNavigationKey(
        row,
        index
      );

    if (!key) {
      return;
    }

    const safeColumn =
      Math.max(
        0,
        Math.min(
          column,
          row.cards.length -
            1
        )
      );

    rowNavigationMemory.set(
      key,
      {
        cardKey:
          homeCardKey(
            row.cards[
              safeColumn
            ]
          ),

        cardIndex:
          safeColumn,

        scrollPosition:
          rowScrollPosition(
            row
          )
      }
    );
  }

  function selectVerticalRow(
    newRow,
    rememberCurrent = true
  ) {
    if (
      !rows.length
    ) {
      return false;
    }

    const targetRowIndex =
      Math.max(
        0,
        Math.min(
          newRow,
          rows.length -
            1
        )
      );

    if (
      rememberCurrent &&
      rows[
        rowIndex
      ] &&
      targetRowIndex !==
        rowIndex
    ) {
      rememberRowNavigation();
    }

    const row =
      rows[
        targetRowIndex
      ];

    if (
      !row?.cards?.length
    ) {
      return false;
    }

    const key =
      rowNavigationKey(
        row,
        targetRowIndex
      );

    const memory =
      key
        ?
          rowNavigationMemory.get(
            key
          )
        :
          null;

    let targetCardIndex =
      0;

    if (memory) {
      const rememberedByKey =
        memory.cardKey
          ?
            row.cards.findIndex(
              card =>
                homeCardKey(
                  card
                ) ===
                memory.cardKey
            )
          :
            -1;

      targetCardIndex =
        rememberedByKey >=
          0
          ?
            rememberedByKey
          :
            Math.max(
              0,
              Math.min(
                memory.cardIndex ||
                  0,
                row.cards.length -
                  1
              )
            );
    }

    selectRow(
      targetRowIndex,
      targetCardIndex
    );

    /*
     * Each media row owns its horizontal history. First entry starts at the
     * first card / beginning. Revisits restore that row's selected card and
     * Jellyfin scroller position instead of inheriting the row above.
     */
    if (
      memory &&
      Number.isFinite(
        memory.scrollPosition
      )
    ) {
      setRowScrollPosition(
        row,
        memory.scrollPosition
      );
    } else if (!memory) {
      resetRowScrollPosition(
        row
      );
    }

    const selected =
      row.cards[
        targetCardIndex
      ];

    if (selected) {
      showFocus(
        selected
      );
    }

    rememberRowNavigation(
      row,
      targetRowIndex,
      targetCardIndex
    );

    return true;
  }

  function selectRow(
    newRow,
    newCard
  ) {
    if (
      !rows.length
    ) {
      return;
    }

    rowIndex =
      Math.max(
        0,
        Math.min(
          newRow,
          rows.length -
            1
        )
      );

    const row =
      rows[
        rowIndex
      ];

    if (
      !row?.cards.length
    ) {
      return;
    }

    cardIndex =
      Math.max(
        0,
        Math.min(
          newCard,
          row.cards.length -
            1
        )
      );

    /*
     * Vertical selection moves only the page/vertical scroller. Horizontal
     * reveal is then handled inside the row itself. Avoid scrollIntoView()
     * because browsers may scroll both axes and offset the whole Jellyfin page.
     */
    ensureRowVisible(
      row
    );

    const selected =
      row.cards[
        cardIndex
      ];

    revealCardHorizontally(
      row,
      selected
    );

    showFocus(
      selected
    );
  }

  function activateCurrentCard() {
    const card =
      rows[
        rowIndex
      ]?.cards[
        cardIndex
      ];

    if (!card) {
      return;
    }

    if (/^#!?\/home(?:[?/?]|$)/i.test(location.hash) && zone === 'library') {
      captureHomeOrigin(card);
    }

    /*
     * SeerrFin's Movies / Shows controls are logical cards for TV navigation,
     * but our generic click() helper intentionally focuses its target first.
     * That browser focus triggers the theme/plugin's larger :focus-visible box
     * behind JellyNav's compact text ring. Activate these two controls without
     * transferring DOM focus, then explicitly clear any focus SeerrFin/Jellyfin
     * may assign during its click handler.
     */
    if (
      card.matches?.(
        '[data-discover-type]'
      )
    ) {
      try {
        card.click();
      } catch (_) {
        return;
      }

      requestAnimationFrame(
        () => {
          try {
            if (
              document.activeElement ===
              card
            ) {
              card.blur();
            }
          } catch (_) {}

          if (
            card.isConnected &&
            visible(
              card
            ) &&
            focusTarget ===
              card
          ) {
            showFocusElement(
              card
            );
          }
        }
      );

      return;
    }

    click(
      card.querySelector(
        '.cardImageContainer[href],' +
        'a[href],' +
        '.cardImageContainer'
      ) ||
      card
    );
  }

  // ============================================================
  // MEDIA BAR
  // ============================================================

  function getActiveMediaSlide() {
    return document.querySelector(
      '.slide.active'
    );
  }

  /*
   * Media Bar autoplay repair. Some Media Bar builds create their slide timer
   * when the slides load and then discard it on the next line
   * (`slideInterval = null`), so the banner never advances on its own. This is
   * the bug patches/media-bar-jellyfin12-autoplay-fix.patch fixes. Without
   * rebuilding the plugin, recreate the timer exactly as Media Bar intended:
   * same interval, and no advancing while paused, while a trailer plays, or
   * while the bar isn't visible. If Media Bar keeps its own timer, nothing
   * is touched.
   */
  class MediaBarTimer {
    constructor(callback, interval) {
      this.callback = callback;
      this.interval = interval;
      this.timerId = null;
      this.resumeId = null;
      this.remaining = interval;
      this.startedAt = null;
    }
    stop() {
      if (this.timerId) { clearInterval(this.timerId); this.timerId = null; }
      if (this.resumeId) { clearTimeout(this.resumeId); this.resumeId = null; }
      this.remaining = this.interval;
      this.startedAt = null;
      return this;
    }
    start() {
      if (this.timerId || this.resumeId) return this;
      this.startedAt = Date.now();
      this.remaining = this.interval;
      this.timerId = setInterval(this.callback, this.interval);
      return this;
    }
    pause() {
      if (!this.timerId && !this.resumeId) return this;
      const elapsed = this.startedAt ? Date.now() - this.startedAt : 0;
      this.remaining = Math.max(0, this.interval - (elapsed % this.interval));
      if (this.timerId) { clearInterval(this.timerId); this.timerId = null; }
      if (this.resumeId) { clearTimeout(this.resumeId); this.resumeId = null; }
      return this;
    }
    resume() {
      if (this.timerId || this.resumeId) return this;
      if (this.remaining >= this.interval) return this.start();
      this.startedAt = Date.now() - (this.interval - this.remaining);
      this.resumeId = setTimeout(() => {
        this.resumeId = null;
        this.startedAt = Date.now();
        this.remaining = this.interval;
        this.timerId = setInterval(this.callback, this.interval);
        this.callback();
      }, this.remaining);
      return this;
    }
    restart() {
      return this.stop().start();
    }
  }

  let mediaBarRepairTimer = null;

  function repairMediaBarAutoplay() {
    const mb = window.slideshowPure;
    const show = mb?.STATE?.slideshow;
    const manager = mb?.SlideshowManager;
    if (!show || !manager || typeof manager.nextSlide !== 'function') return false;

    // Re-check after every (re)load of the slides: that is where the timer is dropped.
    if (!manager.__jellynavAutoplayWrapped && typeof manager.loadSlideshowData === 'function') {
      const load = manager.loadSlideshowData;
      manager.loadSlideshowData = async function (...args) {
        // never leave a repaired timer running beside the one the reload sets up
        if (show.slideInterval instanceof MediaBarTimer) show.slideInterval.stop();
        try {
          return await load.apply(this, args);
        } finally {
          setTimeout(repairMediaBarAutoplay, 0);
        }
      };
      manager.__jellynavAutoplayWrapped = true;
    }

    if (show.isLoading || !show.totalItems) return true;
    const canRun = !show.isPaused && !show.isVideoPlaying && !show.hoverHeld && mb.VisibilityObserver?.wasVisible && !document.hidden;
    if (show.slideInterval) {
      // ours, stopped by a reload: let it run again
      if (show.slideInterval instanceof MediaBarTimer && canRun && !show.slideInterval.timerId && !show.slideInterval.resumeId) {
        show.slideInterval.start();
      }
      return true;
    }

    const interval = Number(mb.CONFIG?.shuffleInterval) || 7000;
    show.slideInterval = new MediaBarTimer(() => {
      if (!show.isPaused && !show.isVideoPlaying && mb.VisibilityObserver?.wasVisible) {
        manager.nextSlide();
      }
    }, interval);
    if (canRun) show.slideInterval.start();
    console.log('[JellyNav] Media Bar autoplay restored');
    return true;
  }


  function getMediaBar() {
    const slide =
      getActiveMediaSlide();

    if (
      !slide ||
      !visible(
        slide
      )
    ) {
      return null;
    }

    return {
      play:
        slide.querySelector(
          'button.play-button'
        ),

      info:
        slide.querySelector(
          'button.detail-button'
        ),

      favorite:
        slide.querySelector(
          'button.favorite-button'
        ),

      previous:
        document.querySelector(
          '#slides-container .left-arrow'
        ) ||
        document.querySelector(
          '.left-arrow'
        ),

      next:
        document.querySelector(
          '#slides-container .right-arrow'
        ) ||
        document.querySelector(
          '.right-arrow'
        )
    };
  }

  /*
   * JellyStream service pages hide the Media Bar and show their own billboard in
   * its place (Play / More Info / Back to Home). Treat those buttons as the media
   * zone so Up from the first row reaches them, and the header beyond.
   */
  function jellyStreamBillboardControls() {
    if (
      !document.documentElement.classList.contains(
        'js-service-open'
      )
    ) {
      return null;
    }

    return [
      ...document.querySelectorAll(
        '.js-view .js-bb .js-bb-btn, .js-view .js-bb .js-back'
      )
    ].filter(
      visible
    );
  }

  function getMediaControls() {
    const jellyStream =
      jellyStreamBillboardControls();

    if (jellyStream) {
      return jellyStream;
    }

    const media =
      getMediaBar();

    return media
      ?
        [
          media.play,
          media.info,
          media.favorite,
          media.previous,
          media.next
        ].filter(
          Boolean
        )
      :
        [];
  }

  function showMediaControlFocus() {
    const controls =
      getMediaControls();

    if (
      !controls.length
    ) {
      hideFocus();

      return;
    }

    mediaControlIndex =
      Math.max(
        0,
        Math.min(
          mediaControlIndex,
          controls.length -
          1
        )
      );

    const target =
      controls[
        mediaControlIndex
      ];

    /*
     * Media Bar owns its slideshow lifecycle. Our remote
     * navigation only paints a visual focus ring; it must not leave
     * browser focus inside the bar because plugin/browser focus
     * handlers may treat that as an active interaction and suspend
     * timed rotation.
     */
    const active =
      document.activeElement;

    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      active.closest?.(
        '#slides-container'
      )
    ) {
      try {
        active.blur();
      } catch (_) {}
    }

    showFocusElement(
      target
    );
  }

  function scrollEverythingToTop() {
    const home =
      document.querySelector(
        '.homeSectionsContainer'
      );

    if (home) {
      home.scrollTop =
        0;
    }

    if (
      document.scrollingElement
    ) {
      document.scrollingElement
        .scrollTop =
        0;
    }

    document.documentElement
      .scrollTop =
      0;

    document.body
      .scrollTop =
      0;
  }

  function enterMediaBar(
    preserve = false
  ) {
    if (
      !getMediaControls()
        .length
    ) {
      return false;
    }

    zone =
      'media';

    if (!preserve) {
      mediaControlIndex =
        0;
    }

    scrollEverythingToTop();

    clearTimeout(
      mediaBarTimer
    );

    mediaBarTimer =
      setTimeout(
        () => {
          if (
            zone ===
            'media'
          ) {
            showMediaControlFocus();
          }
        },
        100
      );

    return true;
  }

  function mediaBarNext() {
    const media =
      getMediaBar();

    if (
      !media?.next ||
      !media.next.isConnected
    ) {
      return;
    }

    /*
     * Media Bar exports its own navigation API as window.slideshowPure.
     * Use that native path when available so manual TV navigation and
     * Media Bar's own slideshow lifecycle stay in the same code path.
     * The real arrow click remains a compatibility fallback.
     */
    if (
      typeof window
        .slideshowPure
        ?.nextSlide ===
      'function'
    ) {
      window
        .slideshowPure
        .nextSlide();
    } else {
      media.next.click();
    }

    clearTimeout(
      mediaBarTimer
    );

    mediaBarTimer =
      setTimeout(
        () => {
          if (
            zone ===
            'media'
          ) {
            showMediaControlFocus();
          }
        },
        350
      );
  }

  function mediaBarPrevious() {
    const media =
      getMediaBar();

    if (
      !media?.previous ||
      !media.previous.isConnected
    ) {
      return;
    }

    if (
      typeof window
        .slideshowPure
        ?.prevSlide ===
      'function'
    ) {
      window
        .slideshowPure
        .prevSlide();
    } else {
      media.previous.click();
    }

    clearTimeout(
      mediaBarTimer
    );

    mediaBarTimer =
      setTimeout(
        () => {
          if (
            zone ===
            'media'
          ) {
            showMediaControlFocus();
          }
        },
        350
      );
  }

  function activateMediaControl() {
    const jellyStream =
      jellyStreamBillboardControls();

    if (jellyStream) {
      jellyStream[
        mediaControlIndex
      ]?.click();

      return;
    }

    const media =
      getMediaBar();

    if (!media) {
      return;
    }

    switch (
      mediaControlIndex
    ) {
      case 0:
        showPlayerLaunchShield();

        media.play
          ?.click();
        break;

      case 1:
        media.info
          ?.click();
        break;

      case 2:
        media.favorite
          ?.click();
        break;

      case 3:
        mediaBarPrevious();
        break;

      case 4:
        mediaBarNext();
        break;
    }
  }

  // ============================================================
  // SPATIAL NAVIGATION
  // ============================================================

  function spatialNext(
    direction,
    targets,
    index
  ) {
    const from =
      targets[
        index
      ];

    if (!from) {
      return -1;
    }

    const fromRect =
      from.getBoundingClientRect();

    const fromX =
      fromRect.left +
      fromRect.width /
      2;

    const fromY =
      fromRect.top +
      fromRect.height /
      2;

    let best =
      -1;

    let bestScore =
      Infinity;

    targets.forEach(
      (
        target,
        targetIndex
      ) => {
        if (
          targetIndex ===
          index ||
          !visible(
            target
          )
        ) {
          return;
        }

        const targetRect =
          target.getBoundingClientRect();

        const targetX =
          targetRect.left +
          targetRect.width /
          2;

        const targetY =
          targetRect.top +
          targetRect.height /
          2;

        const dx =
          targetX -
          fromX;

        const dy =
          targetY -
          fromY;

        const primary =
          direction ===
          'left'
            ? -dx
            :
          direction ===
          'right'
            ? dx
            :
          direction ===
          'up'
            ? -dy
            :
              dy;

        if (
          primary <=
          4
        ) {
          return;
        }

        const secondary =
          (
            direction ===
            'left' ||
            direction ===
            'right'
          )
            ?
              Math.abs(
                dy
              )
            :
              Math.abs(
                dx
              );

        let score =
          primary +
          secondary *
          0.6;

        const overlap =
          (
            direction ===
            'left' ||
            direction ===
            'right'
          )
            ?
              Math.min(
                fromRect.bottom,
                targetRect.bottom
              ) -
              Math.max(
                fromRect.top,
                targetRect.top
              )
            :
              Math.min(
                fromRect.right,
                targetRect.right
              ) -
              Math.max(
                fromRect.left,
                targetRect.left
              );

        if (
          overlap >
          0
        ) {
          score -=
            Math.min(
              secondary,
              300
            ) *
            0.4;
        }

        if (
          score <
          bestScore
        ) {
          bestScore =
            score;

          best =
            targetIndex;
        }
      }
    );

    return best;
  }

  function setExt(
    context,
    root,
    targets,
    preferred = null,
    forcePreferred = false
  ) {
    const previous =
      !forcePreferred &&
      extContext ===
      context && extRoot === root
        ?
          extTargets[
            extIndex
          ]
        :
          null;

    extContext =
      context;

    extRoot =
      root;

    extTargets =
      uniqueVisible(
        targets
      );

    if (
      !extTargets.length
    ) {
      extIndex =
        0;

      hideFocus();

      return false;
    }

    let index =
      previous
        ?
          extTargets.indexOf(
            previous
          )
        :
          -1;

    if (
      index <
      0 &&
      preferred
    ) {
      index =
        extTargets.indexOf(
          preferred
        );
    }

    extIndex =
      index >=
      0
        ? index
        : 0;

    const target =
      extTargets[
        extIndex
      ];

    if (
      context ===
      'detail'
    ) {
      scrollDetailTarget(
        target
      );
    } else if (
      context ===
      'seerr-grid'
    ) {
      scrollSeerrGridTarget(
        target,
        root
      );
    } else {
      scrollModalTarget(
        target,
        root
      );
    }

    showFocusElement(target);

    return true;
  }

  function extTargetsStillValid(
    root
  ) {
    return (
      extRoot ===
      root &&
      extTargets.length >
      0 &&
      extTargets.every(
        el =>
          el?.isConnected &&
          visible(
            el
          )
      )
    );
  }

  function moveExt(
    direction
  ) {
    let detailHorizontal =
      null;

    if (
      extContext ===
        'detail' &&
      [
        'left',
        'right'
      ].includes(
        direction
      )
    ) {
      detailHorizontal =
        detailHorizontalNeighbor(
          direction
        );
    }

    let next =
      detailHorizontal?.target
        ?
          extTargets.indexOf(
            detailHorizontal.target
          )
        :
          spatialNext(
            direction,
            extTargets,
            extIndex
          );

    // On Details, visit the next vertical band even when Request More is
    // right-aligned far from Play. Horizontal distance must not skip a section.
    if (extContext === 'detail' && ['up','down'].includes(direction)) {
      const from = extTargets[extIndex]?.getBoundingClientRect();
      if (from) {
        const candidates = extTargets.map((el,index) => ({ el,index,rect:el.getBoundingClientRect() }))
          .filter(item => item.index !== extIndex && visible(item.el))
          .map(item => ({ ...item, gap: direction === 'down' ? item.rect.top - from.bottom : from.top - item.rect.bottom }))
          .filter(item => item.gap >= -4);
        if (candidates.length) {
          const gap = Math.min(...candidates.map(item => item.gap));
          candidates.sort((a,b) => {
            const aBand = a.gap <= gap + 24, bBand = b.gap <= gap + 24;
            if (aBand !== bBand) return aBand ? -1 : 1;
            return Math.abs(a.rect.left + a.rect.width/2 - (from.left + from.width/2)) -
              Math.abs(b.rect.left + b.rect.width/2 - (from.left + from.width/2));
          });
          next = candidates[0].index;
        }
      }
    }

    if (
      detailHorizontal &&
      !detailHorizontal.target
    ) {
      return false;
    }

    if (
      next <
      0
    ) {
      return false;
    }

    extIndex =
      next;

    const target =
      extTargets[
        extIndex
      ];

    if (
      extContext ===
      'detail'
    ) {
      scrollDetailTarget(
        target,
        direction
      );
    } else if (
      extContext ===
      'seerr-grid'
    ) {
      scrollSeerrGridTarget(
        target,
        extRoot
      );
    } else {
      scrollModalTarget(
        target,
        extRoot
      );
    }

    showFocusElement(target);

    return true;
  }

  // ============================================================
  // SEERRFIN
  // ============================================================

  function seerrInfoModal() {
    return [
      ...document.querySelectorAll(
        '.bst-popout-wrapper'
      )
    ].find(
      visible
    ) || null;
  }

  function seerrActionTargets(
    root
  ) {
    return root
      ?
        sortVisual(
          uniqueVisible([
            ...root.querySelectorAll(
              'button:not([disabled])'
            )
          ])
        )
      :
        [];
  }

  function seerrPageRoot() {
    for (
      const selector of
      [
        '.seerrfin-discover-sections',
        '.seerrfin-movies-sections',
        '.seerrfin-tv-sections',
        '.seerrfin-requests-sections',
        '.seerrfin-search-sections'
      ]
    ) {
      const found = [
        ...document.querySelectorAll(
          selector
        )
      ].find(
        visible
      );

      if (found) {
        return found;
      }
    }

    return [
      ...document.querySelectorAll(
        '.tabContent.is-active,' +
        '.pageTabContent.is-active'
      )
    ].find(
      el =>
        visible(
          el
        ) &&
        el.querySelector(
          '.seerrfin-poster-section,' +
          '.seerrfin-carousel-section,' +
          '[class*="seerrfin-"]'
        )
    ) || null;
  }

  function seerrGridRoot() {
    return [
      ...document.querySelectorAll(
        '[data-seerrfin-grid-view]'
      )
    ].find(
      visible
    ) || null;
  }

  function seerrGridCards(
    root
  ) {
    return root
      ?
        sortVisual(
          uniqueVisible([
            ...root.querySelectorAll(
              '.itemsContainer > .card,' +
              '[data-seerrfin-native-card="true"]'
            )
          ])
        )
      :
        [];
  }

  function seerrGridTargets(
    root,
    cards = null
  ) {
    rebuildHeaderTargets();

    cards =
      cards ||
      seerrGridCards(
        root
      );

    const back =
      root?.querySelector(
        '[data-grid-nav="back"]'
      );

    const loadMore =
      root?.querySelector(
        '[data-seerrfin-loadmore] button:not([disabled])'
      );

    return uniqueVisible([
      ...headerTargets,
      back,
      ...cards,
      loadMore
    ]);
  }

  function enterSeerrGrid(
    root
  ) {
    if (!root) {
      return false;
    }

    const cards =
      seerrGridCards(
        root
      );

    const targets =
      seerrGridTargets(
        root,
        cards
      );

    if (!targets.length) {
      return false;
    }

    zone =
      'seerr-grid';

    /*
     * The grid shell appears before SeerrFin's async cards. If Back was
     * temporarily selected while the shell was empty, do not preserve that
     * placeholder selection once the first real card arrives.
     */
    if (
      cards.length
    ) {
      extContext =
        null;

      extRoot =
        null;

      extTargets =
        [];

      extIndex =
        0;
    }

    return setExt(
      'seerr-grid',
      root,
      targets,
      cards[0] ||
      root.querySelector(
        '[data-grid-nav="back"]'
      ) ||
      targets[0]
    );
  }

  function buildSeerrRows(root) {
    const mediaRows =
      buildRowsWithin(
        root
      ).sort(
        (a, b) =>
          a.container
            .getBoundingClientRect()
            .top -
          b.container
            .getBoundingClientRect()
            .top
      );

    const discoverModes =
      uniqueVisible([
        ...root.querySelectorAll(
          '[data-discover-type]'
        )
      ]);

    if (
      discoverModes.length
    ) {
      const settings =
        uniqueVisible([
          ...root.querySelectorAll(
            '[data-filter-open],' +
            '.seerrfin-filter-heading button'
          )
        ]);

      const controls =
        uniqueVisible([
          ...discoverModes,
          ...settings
        ]).filter(
          control =>
            !control.matches?.(
              '.seerrfin-discover-requests'
            )
        );

      const rows = [];

      if (
        controls.length
      ) {
        rows.push({
          container:
            root.querySelector(
              '.seerrfin-discover-panel'
            ) ||
            controls[0]
              .parentElement ||
            root,

          section:
            root,

          scroller:
            null,

          /*
           * Logical TV row only. Requests remains visible/clickable with a
           * pointer but is intentionally skipped by D-pad navigation.
           */
          cards:
            controls
        });
      }

      rows.push(
        ...mediaRows
      );

      return rows;
    }

    const found =
      [...mediaRows];

    const groups =
      new Map();

    for (
      const control of
      uniqueVisible([
        ...root.querySelectorAll(
          '.seerrfin-discover-panel button,' +
          '.seerrfin-filter-heading button'
        )
      ]).filter(
        el =>
          !el.matches?.(
            '.seerrfin-discover-requests'
          )
      )
    ) {
      const container =
        control.parentElement;

      if (
        !groups.has(
          container
        )
      ) {
        groups.set(
          container,
          []
        );
      }

      groups
        .get(
          container
        )
        .push(
          control
        );
    }

    for (
      const [
        container,
        cards
      ] of groups
    ) {
      found.push({
        container,
        section:
          container,
        scroller:
          null,
        cards:
          sortVisual(
            cards
          )
      });
    }

    return found.sort(
      (a, b) =>
        a.container
          .getBoundingClientRect()
          .top -
        b.container
          .getBoundingClientRect()
          .top
    );
  }

  function enterSeerrDiscovery() {
    const grid =
      seerrGridRoot();

    if (grid) {
      return enterSeerrGrid(
        grid
      );
    }

    const root =
      seerrPageRoot();

    if (!root) {
      return false;
    }

    const found =
      buildSeerrRows(
        root
      );

    if (
      !found.length
    ) {
      return false;
    }

    rows =
      found;

    rowIndex =
      Math.max(
        0,
        Math.min(
          rowIndex,
          rows.length -
          1
        )
      );

    cardIndex =
      Math.max(
        0,
        Math.min(
          cardIndex,
          rows[
            rowIndex
          ].cards.length -
          1
        )
      );

    zone =
      'seerr-library';

    ensureRowVisible(
      rows[
        rowIndex
      ]
    );

    showFocus(
      rows[
        rowIndex
      ].cards[
        cardIndex
      ]
    );

    return true;
  }

  // ============================================================
  // WATCHLIST UI INTEGRATION
  // ============================================================

  function watchlistLayer() {
    const dialog = [
      ...document.querySelectorAll(
        '.jws3-dialog'
      )
    ].find(
      visible
    );

    if (dialog) {
      return {
        type:
          'watchlist-dialog',

        root:
          dialog
      };
    }

    const overlay =
      document.getElementById(
        'jws3-overlay'
      );

    if (
      overlay &&
      !overlay.hidden &&
      visible(
        overlay
      )
    ) {
      return {
        type:
          'watchlist',

        root:
          overlay
      };
    }

    return null;
  }

  function watchlistHeaderRow() {
    return uniqueVisible([
      ...document.querySelectorAll(
        '.skinHeader .headerTabs .emby-tab-button,' +
        '.headerTabs .emby-tab-button'
      )
    ]);
  }

  function watchlistInteractive(root, selector) {
    if (!root) return [];

    return uniqueVisible([
      ...root.querySelectorAll(selector)
    ]).filter(
      el =>
        !el.matches('.jws3-card-remove') &&
        !el.closest('[hidden],[aria-hidden="true"]')
    );
  }

  function watchlistVisualRows(elements) {
    const metrics =
      new Map();

    for (const el of elements) {
      metrics.set(
        el,
        el.getBoundingClientRect()
      );
    }

    const sorted =
      [...elements].sort(
        (left, right) => {
          const a =
            metrics.get(left);

          const b =
            metrics.get(right);

          const tolerance =
            Math.max(
              24,
              Math.min(
                a.height,
                b.height
              ) * 0.45
            );

          return (
            Math.abs(
              a.top -
              b.top
            ) <= tolerance
          )
            ? a.left - b.left
            : a.top - b.top;
        }
      );

    const rows = [];

    for (const el of sorted) {
      const rect =
        metrics.get(el);

      const center =
        rect.top +
        rect.height / 2;

      let row =
        rows.find(
          entry =>
            Math.abs(
              entry.center -
              center
            ) <=
            Math.max(
              28,
              Math.min(
                rect.height,
                entry.height
              ) * 0.45
            )
        );

      if (!row) {
        row = {
          center,
          height:
            rect.height,
          items: []
        };

        rows.push(
          row
        );
      }

      row.items.push(
        el
      );

      row.height =
        Math.max(
          row.height,
          rect.height
        );
    }

    return rows
      .sort(
        (left, right) =>
          left.center -
          right.center
      )
      .map(
        row =>
          row.items.sort(
            (left, right) =>
              metrics.get(left).left -
              metrics.get(right).left
          )
      );
  }

  function watchlistRows(layer) {
    const root = layer?.root;
    if (!root) return [];

    if (layer.type === 'watchlist-dialog') {
      return watchlistVisualRows(
        watchlistInteractive(
          root,
          'button:not([disabled]),' +
          'input:not([type="hidden"]):not([disabled]),' +
          'select:not([disabled]),' +
          'textarea:not([disabled])'
        )
      );
    }

    if (
      !watchlistRowsDirty &&
      watchlistRowsCacheRoot ===
        root &&
      root.isConnected
    ) {
      return watchlistRowsCache;
    }

    const rows = [];

    const header = watchlistHeaderRow();
    if (header.length) rows.push(header);

    const sections = watchlistInteractive(root,'.jws3-tabs .jws3-tab');
    if (sections.length) rows.push(sections);

    const shell = root.querySelector('.jws3-shell') || root;

    for (const child of shell.children) {
      if (child.matches?.('.jws3-head')) continue;

      if (
        child.matches?.(
          '.jws3-toolbar,' +
          '.jws3-tools,' +
          '.jws3-chips,' +
          '.jws3-stats-nav'
        )
      ) {
        const controls = watchlistInteractive(
          child,
          'button:not([disabled]),' +
          'input:not([type="hidden"]):not([disabled]),' +
          'select:not([disabled]),' +
          'textarea:not([disabled])'
        );

        if (controls.length) rows.push(controls);
      }
    }

    const progressRows =
      watchlistInteractive(
        root,
        '.jws3-progress-row'
      );

    if (progressRows.length) {
      rows.push(
        ...watchlistVisualRows(
          progressRows
        )
      );
    } else {
      const content =
        watchlistInteractive(
          root,
          '.jws3-card-open'
        );

      rows.push(
        ...watchlistVisualRows(
          content
        )
      );
    }
    watchlistRowsCache =
      rows.filter(
        row =>
          row.length
      );

    watchlistRowsCacheRoot =
      root;

    watchlistRowsDirty =
      false;

    return watchlistRowsCache;
  }

  function flattenWatchlistRows(rows) {
    return rows.flat();
  }

  function watchlistPositionForTarget(rows, target) {
    if (!target) return null;

    for (let row = 0; row < rows.length; row++) {
      const col = rows[row].indexOf(target);
      if (col >= 0) return { row, col };
    }

    return null;
  }

  function watchlistTargetKey(target) {
    if (!target) return null;

    return {
      id: target.id || null,
      section: target.dataset?.section || null,
      aria: target.getAttribute?.('aria-label') || null,
      title: target.getAttribute?.('title') || null,
      text: (target.textContent || '').replace(/\s+/g,' ').trim(),
      tag: target.tagName,

      progressTitle:
        target.matches?.(
          '.jws3-progress-row'
        )
          ? (
              target.querySelector(
                '.jws3-progress-info h3'
              )?.textContent ||
              ''
            ).trim()
          : null
    };
  }

  function findWatchlistTargetByKey(rows, key) {
    if (!key) return null;
    const targets = flattenWatchlistRows(rows);

    return (
      targets.find(el => key.id && el.id === key.id) ||
      targets.find(el => key.section && el.dataset?.section === key.section) ||
      targets.find(el => key.aria && el.getAttribute?.('aria-label') === key.aria) ||
      targets.find(el => key.title && el.getAttribute?.('title') === key.title) ||
      targets.find(el =>
        key.progressTitle &&
        el.matches?.(
          '.jws3-progress-row'
        ) &&
        (
          el.querySelector(
            '.jws3-progress-info h3'
          )?.textContent ||
          ''
        ).trim() ===
          key.progressTitle
      ) ||
      targets.find(el =>
        key.text &&
        el.tagName === key.tag &&
        (el.textContent || '').replace(/\s+/g,' ').trim() === key.text
      ) ||
      null
    );
  }

  function watchlistTargets(root) {
    const layer = watchlistLayer();
    if (!layer || layer.root !== root) return [];
    return flattenWatchlistRows(watchlistRows(layer));
  }

  function watchlistVisualTarget(target) {
    if (!target) return null;

    if (
      target.matches(
        '.jws3-progress-row'
      )
    ) {
      return target;
    }

    if (target.matches('.jws3-card-open')) {
      return target.querySelector('.jws3-poster') || target;
    }

    return target;
  }

  function showWatchlistFocus(
    rows = null,
    layer = null
  ) {
    layer =
      layer ||
      watchlistLayer();

    if (!layer) {
      hideFocus();
      return;
    }

    rows =
      rows ||
      watchlistRows(
        layer
      );
    if (!rows.length) {
      hideFocus();
      return;
    }

    watchlistRow = Math.max(0,Math.min(watchlistRow,rows.length-1));
    watchlistCol = Math.max(0,Math.min(watchlistCol,rows[watchlistRow].length-1));

    const target = rows[watchlistRow][watchlistCol];

    extContext = layer.type;
    extRoot = layer.root;
    extTargets = flattenWatchlistRows(rows);
    extIndex = extTargets.indexOf(target);

    if (!target) {
      hideFocus();
      return;
    }

    scrollModalTarget(target,layer.root);

    try {
      target.focus?.({preventScroll:true});
    } catch (_) {
      try { target.focus?.(); } catch (_) {}
    }

    if (watchlistActionFocus) {
      watchlistActionFocus.classList.remove(
        'jfTvWatchlistActionFocus'
      );
      watchlistActionFocus = null;
    }

    if (
      target.matches?.(
        '.jws3-progress-row'
      )
    ) {
      const action =
        target.querySelector(
          '.jws3-progress-info button:not([disabled])'
        );

      if (action) {
        action.classList.add(
          'jfTvWatchlistActionFocus'
        );
        watchlistActionFocus =
          action;
      }
    }

    showFocusElement(
      watchlistVisualTarget(
        target
      )
    );
  }

  function enterWatchlistLayer(layer, preferred = null) {
    const rows = watchlistRows(layer);

    zone = layer?.type || 'watchlist';
    extContext = layer?.type || 'watchlist';
    extRoot = layer?.root || null;
    extTargets = flattenWatchlistRows(rows);

    if (!rows.length) {
      watchlistRow = 0;
      watchlistCol = 0;
      extIndex = 0;
      hideFocus();
      return false;
    }

    let target = preferred;

    if (watchlistPendingRestore) {
      target = findWatchlistTargetByKey(rows,watchlistPendingRestore.key) || target;

      if (!target) {
        watchlistRow = Math.min(watchlistPendingRestore.row,rows.length-1);
        watchlistCol = Math.min(watchlistPendingRestore.col,rows[watchlistRow].length-1);
      }

      watchlistPendingRestore = null;
    }

    if (!target) {
      const active = document.activeElement;

      if (
        active instanceof Element &&
        (layer.root.contains(active) || active.id === 'jws3-home-tab')
      ) {
        target = active;
      }
    }

    if (!target) {
      target =
        rows.flat().find(el => el.matches?.('.jws3-tab[aria-pressed="true"]')) ||
        rows[0][0];
    }

    const position = watchlistPositionForTarget(rows,target);

    if (position) {
      watchlistRow = position.row;
      watchlistCol = position.col;
    }

    showWatchlistFocus(
      rows,
      layer
    );

    return true;
  }

  function restoreAfterWatchlistClose() {
    watchlistPendingRestore =
      null;

    setTimeout(
      () => {
        const layer =
          watchlistLayer();

        if (layer) {
          enterWatchlistLayer(
            layer
          );

          return;
        }

        const returnKey =
          (
            watchlistReturnTabKey &&
            watchlistReturnTabKey !==
              'watchlist'
          )
            ? watchlistReturnTabKey
            :
          (
            parentMainTabKey &&
            parentMainTabKey !==
              'watchlist'
          )
            ? parentMainTabKey
            :
              'home';

        resetTransientNavigationState(
          'route-reset'
        );

        rebuildHeaderTargets();

        const target =
          mainTabTarget(
            returnKey
          );

        if (
          target &&
          visible(
            target
          )
        ) {
          parentMainTabKey =
            returnKey;

          const index =
            headerTargets.indexOf(
              target
            );

          if (
            index >= 0
          ) {
            headerIndex =
              index;
          }

          zone =
            'header';

          /*
           * JellyMark restores native tab classes itself, but its saved
           * lastFocus can be the injected Watchlist tab. Override DOM focus
           * to the real tab that was active before Watchlist opened.
           */
          try {
            target.focus({
              preventScroll:
                true
            });
          } catch (_) {}

          showFocusElement(
            target
          );

          return;
        }

        resolveContext();
      },
      80
    );
  }

  function closeWatchlistLayer(layer) {
    const root = layer?.root;
    if (!root) return false;

    if (
      layer.type === 'watchlist-dialog' &&
      typeof root.jwsClose === 'function'
    ) {
      root.jwsClose();
      restoreAfterWatchlistClose();
      return true;
    }

    const close = [
      ...root.querySelectorAll(
        '.btnClose,' +
        '[aria-label="Back to Jellyfin"]'
      )
    ].find(visible);

    if (close) {
      click(close);
      restoreAfterWatchlistClose();
      return true;
    }

    return false;
  }

  function activateWatchlistTarget(target) {
    if (!target) return false;

    if (
      target.matches?.(
        '.jws3-progress-row'
      )
    ) {
      watchlistPendingRestore = {
        row: watchlistRow,
        col: watchlistCol,
        key:
          watchlistTargetKey(
            target
          )
      };

      const action =
        target.querySelector(
          '.jws3-progress-info button:not([disabled])'
        );

      return action
        ? click(
            action
          )
        : false;
    }

    if (target instanceof HTMLSelectElement) {
      return enterSelectMode(target,target);
    }

    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    ) {
      openKeyboard(target);
      return true;
    }

    const label = (
      target.getAttribute?.('aria-label') ||
      target.textContent ||
      ''
    ).trim();

    const isRefresh = /refresh/i.test(label) || label === '↻';

    if (!isRefresh) {
      watchlistPendingRestore = {
        row: watchlistRow,
        col: watchlistCol,
        key: watchlistTargetKey(target)
      };
    } else {
      watchlistPendingRestore = null;
    }

    const activated = click(target);

    setTimeout(() => {
      const layer = watchlistLayer();

      if (layer) {
        enterWatchlistLayer(layer);
      } else {
        restoreAfterWatchlistClose();
      }
    },90);

    return activated;
  }

  function handleWatchlist(event, layer) {
    if (['Escape','BrowserBack','GoBack'].includes(event.key)) {
      consume(
        event
      );

      if (
        layer.type ===
          'watchlist-dialog'
      ) {
        closeWatchlistLayer(
          layer
        );

        return true;
      }

      const backRows =
        watchlistRows(
          layer
        );

      if (
        !backRows.length
      ) {
        return true;
      }

      const mainPosition =
        watchlistPositionForTarget(
          backRows,
          document.getElementById(
            'jws3-home-tab'
          )
        );

      const sectionRow =
        backRows.findIndex(
          row =>
            row.some(
              target =>
                target.matches?.(
                  '.jws3-tab'
                )
            )
        );

      const current =
        backRows[
          watchlistRow
        ]?.[
          watchlistCol
        ];

      const currentIsHeader =
        !!current &&
        !!mainPosition &&
        watchlistRow ===
          mainPosition.row;

      const currentIsSection =
        !!current?.matches?.(
          '.jws3-tab'
        );

      /*
       * Short Back stays inside Watchlist:
       * content/controls -> active sub-tab -> main Watchlist tab -> no-op.
       * JellyMark keeps the main Watchlist tab active while the overlay is
       * open. Long Back is handled separately and still goes Universal Home.
       */
      if (
        current?.id ===
          'jws3-home-tab'
      ) {
        showWatchlistFocus(
          backRows,
          layer
        );

        return true;
      }

      if (
        currentIsHeader ||
        currentIsSection
      ) {
        if (mainPosition) {
          watchlistRow =
            mainPosition.row;

          watchlistCol =
            mainPosition.col;
        }
      } else if (
        sectionRow >=
          0
      ) {
        watchlistRow =
          sectionRow;

        const activeCol =
          backRows[
            sectionRow
          ].findIndex(
            target =>
              target.getAttribute?.(
                'aria-pressed'
              ) ===
                'true'
          );

        watchlistCol =
          activeCol >= 0
            ? activeCol
            : 0;
      } else if (
        mainPosition
      ) {
        watchlistRow =
          mainPosition.row;

        watchlistCol =
          mainPosition.col;
      }

      showWatchlistFocus(
        backRows,
        layer
      );

      return true;
    }

    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        ' '
      ].includes(event.key)
    ) {
      return false;
    }

    consume(event);

    const rows = watchlistRows(layer);

    if (!rows.length) {
      hideFocus();
      return true;
    }

    watchlistRow = Math.max(0,Math.min(watchlistRow,rows.length-1));
    watchlistCol = Math.max(0,Math.min(watchlistCol,rows[watchlistRow].length-1));

    if (event.key === 'ArrowLeft') {
      watchlistCol = Math.max(0,watchlistCol-1);
    } else if (event.key === 'ArrowRight') {
      watchlistCol = Math.min(rows[watchlistRow].length-1,watchlistCol+1);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const current =
        rows[
          watchlistRow
        ][
          watchlistCol
        ];

      /*
       * The Watchlist main tab is part of Jellyfin's header, outside the
       * overlay DOM. Make the TV handoff deterministic: Down always enters
       * the Watchlist section-tab row, selecting its active section.
       */
      if (
        event.key ===
          'ArrowDown' &&
        current?.id ===
          'jws3-home-tab'
      ) {
        const sectionRow =
          rows.findIndex(
            row =>
              row.some(
                target =>
                  target.matches?.(
                    '.jws3-tab'
                  )
              )
          );

        if (sectionRow >= 0) {
          watchlistRow =
            sectionRow;

          const activeCol =
            rows[
              sectionRow
            ].findIndex(
              target =>
                target.getAttribute?.(
                  'aria-pressed'
                ) ===
                  'true'
            );

          watchlistCol =
            activeCol >= 0
              ? activeCol
              : 0;
        }
      } else {
        const rect =
          current?.getBoundingClientRect();

        const currentX =
          rect
            ? rect.left +
              rect.width / 2
            : 0;

        const nextRow =
          event.key ===
            'ArrowUp'
            ? watchlistRow - 1
            : watchlistRow + 1;

        if (
          nextRow >= 0 &&
          nextRow < rows.length
        ) {
          watchlistRow =
            nextRow;

          let bestCol =
            0;

          let bestDistance =
            Infinity;

          const targetMetrics =
            rows[
              watchlistRow
            ].map(
              target => ({
                target,
                rect:
                  target.getBoundingClientRect()
              })
            );

          targetMetrics.forEach(
            (
              entry,
              index
            ) => {
              const x =
                entry.rect.left +
                entry.rect.width / 2;

              const distance =
                Math.abs(
                  x -
                  currentX
                );

              if (
                distance <
                bestDistance
              ) {
                bestDistance =
                  distance;

                bestCol =
                  index;
              }
            }
          );

          watchlistCol =
            bestCol;
        }
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      return activateWatchlistTarget(rows[watchlistRow][watchlistCol]);
    }

    showWatchlistFocus(
      rows,
      layer
    );

    return true;
  }

  // ============================================================
  // JELLYFIN ENHANCED
  // ============================================================

  function enhancedInfoModal() {
    return [
      ...document.querySelectorAll(
        '.je-more-info-modal.active'
      )
    ].find(
      visible
    ) || null;
  }

  function enhancedPrimaryTargets(
    root
  ) {
    return uiControlTargets(root);
  }

  function enhancedPopupRows(
    root
  ) {
    return watchlistVisualRows(
      enhancedPrimaryTargets(
        root
      )
    );
  }

  function moveEnhancedPopup(
    direction,
    root
  ) {
    const previous =
      extTargets[
        extIndex
      ];

    const targets =
      enhancedPrimaryTargets(
        root
      );

    extContext =
      'enhanced-modal';

    extRoot =
      root;

    extTargets =
      targets;

    if (
      !targets.length
    ) {
      extIndex =
        0;

      hideFocus();
      return false;
    }

    let current =
      previous &&
      targets.includes(
        previous
      )
        ? previous
        :
          targets.find(
            target =>
              target.matches?.(
                '.jellyseerr-request-button:not([disabled]),' +
                '.jellyseerr-modal-button-primary:not([disabled])'
              )
          ) ||
          targets[0];

    const visualRows =
      watchlistVisualRows(
        targets
      );

    let position =
      watchlistPositionForTarget(
        visualRows,
        current
      ) || {
        row:
          0,
        col:
          0
      };

    if (
      direction ===
        'left' ||
      direction ===
        'right'
    ) {
      position.col =
        Math.max(
          0,
          Math.min(
            visualRows[
              position.row
            ].length -
              1,
            position.col +
              (
                direction ===
                  'right'
                  ? 1
                  : -1
              )
          )
        );
    } else {
      const currentRect =
        visualRows[
          position.row
        ][
          position.col
        ].getBoundingClientRect();

      const currentX =
        currentRect.left +
        currentRect.width /
          2;

      const nextRow =
        position.row +
        (
          direction ===
            'down'
            ? 1
            : -1
        );

      if (
        nextRow >= 0 &&
        nextRow <
          visualRows.length
      ) {
        position.row =
          nextRow;

        let bestCol =
          0;

        let bestDistance =
          Infinity;

        visualRows[
          nextRow
        ].forEach(
          (
            target,
            index
          ) => {
            const rect =
              target
                .getBoundingClientRect();

            const distance =
              Math.abs(
                rect.left +
                rect.width /
                  2 -
                currentX
              );

            if (
              distance <
              bestDistance
            ) {
              bestDistance =
                distance;

              bestCol =
                index;
            }
          }
        );

        position.col =
          bestCol;
      }
    }

    current =
      visualRows[
        position.row
      ][
        position.col
      ];

    extIndex =
      targets.indexOf(
        current
      );

    scrollModalTarget(
      current,
      root
    );

    showFocusElement(
      current
    );

    return true;
  }

  function looksLikeRequestForm(
    root
  ) {
    if (
      !root ||
      !visible(
        root
      )
    ) {
      return false;
    }

    const field =
      root.querySelector(
        '.bst-season-option,' +
        '.bst-season-checkbox,' +
        '.bst-quality-option,' +
        '.bst-quality-continue,' +
        'select,' +
        '[role="combobox"],' +
        'input[type="checkbox"],' +
        'input[type="radio"],' +
        '[class*="root-folder" i],' +
        '[class*="quality-profile" i]'
      );

    return (
      !!field &&
      /request|season|quality|root folder|destination|server/i
        .test(
          root.innerText ||
          ''
        )
    );
  }

  function requestFormRoot() {
    const seerr = [
      ...document.querySelectorAll(
        '.bst-quality-wrapper'
      )
    ].filter(
      visible
    );

    if (
      seerr.length
    ) {
      return seerr[
        seerr.length -
        1
      ];
    }

    /*
     * Same set of elements as before. Case-insensitive class-substring
     * selectors scan every element on the page, so match "request" once and
     * narrow in JS instead of running three scans on every key press.
     */
    const named = [
      ...document.querySelectorAll(
        '.jellyseerr-season-modal,' +
        '[role="dialog"],' +
        '.modal-overlay,' +
        '.modal-container,' +
        '.formDialog,' +
        '.dialog'
      )
    ];
    const requestClassed = [
      ...document.querySelectorAll('[class*="request" i]')
    ].filter(el =>
      /request-modal|advanced-request|request-dialog/i.test(el.getAttribute('class') || '')
    );
    const candidates = (
      requestClassed.length
        ? [...new Set([...named, ...requestClassed])].sort((a, b) =>
            a === b ? 0 : (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1)
        : named
    ).filter(
      el =>
        visible(
          el
        ) &&
        looksLikeRequestForm(
          el
        )
    );

    if (
      !candidates.length
    ) {
      return null;
    }

    candidates.sort(
      (
        a,
        b
      ) => {
        const ar =
          a.getBoundingClientRect();

        const br =
          b.getBoundingClientRect();

        return (
          ar.width *
          ar.height
        ) -
        (
          br.width *
          br.height
        );
      }
    );

    return candidates[0];
  }

  function associatedLabel(
    input,
    root
  ) {
    if (!input) {
      return null;
    }

    if (
      input.id
    ) {
      try {
        const label =
          root.querySelector(
            `label[for="${CSS.escape(
              input.id
            )}"]`
          );

        if (
          label &&
          visible(
            label
          )
        ) {
          return label;
        }
      } catch (_) {}
    }

    const wrapped =
      input.closest(
        'label'
      );

    return (
      wrapped &&
      visible(
        wrapped
      )
        ? wrapped
        : null
    );
  }

  function findFormFieldByLabel(
    root,
    regex
  ) {
    for (
      const label of
      root.querySelectorAll(
        'label,' +
        '.fieldDescription,' +
        '.inputLabel,' +
        '[class*="label" i]'
      )
    ) {
      const text =
        (
          label.innerText ||
          label.textContent ||
          ''
        )
          .replace(
            /\s+/g,
            ' '
          )
          .trim();

      if (
        !regex.test(
          text
        )
      ) {
        continue;
      }

      if (
        label.htmlFor
      ) {
        try {
          const control =
            root.querySelector(
              `#${CSS.escape(
                label.htmlFor
              )}`
            );

          if (
            control &&
            visible(
              control
            )
          ) {
            return control;
          }
        } catch (_) {}
      }

      const inside =
        label.querySelector(
          'select,' +
          '[role="combobox"],' +
          'button,' +
          'input'
        );

      if (
        inside &&
        visible(
          inside
        )
      ) {
        return inside;
      }

      const nearby =
        label.parentElement
          ?.querySelector(
            'select,' +
            '[role="combobox"],' +
            'button:not([disabled]),' +
            'input'
          );

      if (
        nearby &&
        visible(
          nearby
        )
      ) {
        return nearby;
      }
    }

    return null;
  }

  const requestServerField =
    root =>
      findFormFieldByLabel(
        root,
        /destination\s*server/i
      ) ||
      findFormFieldByLabel(
        root,
        /^server$/i
      );

  const requestQualityField =
    root =>
      findFormFieldByLabel(
        root,
        /quality\s*profile/i
      );

  const requestRootField =
    root =>
      findFormFieldByLabel(
        root,
        /root\s*folder/i
      );

  function requestFormTargets(
    root
  ) {
    const result =
      [];

    const add =
      el => {
        if (
          el &&
          visible(
            el
          ) &&
          !result.includes(
            el
          )
        ) {
          result.push(
            el
          );
        }
      };

    root
      .querySelectorAll(
        '.bst-season-option'
      )
      .forEach(
        add
      );

    root
      .querySelectorAll(
        '.bst-quality-option'
      )
      .forEach(
        add
      );

    root
      .querySelectorAll(
        '.bst-quality-continue'
      )
      .forEach(
        add
      );

    add(
      requestServerField(
        root
      )
    );

    add(
      requestRootField(
        root
      )
    );

    add(
      requestQualityField(
        root
      )
    );

    root
      .querySelectorAll(
        'select:not([disabled]),' +
        '[role="combobox"]'
      )
      .forEach(
        add
      );

    root
      .querySelectorAll(
        'input[type="checkbox"]:not([disabled]),' +
        'input[type="radio"]:not([disabled])'
      )
      .forEach(
        input => {
          add(
            associatedLabel(
              input,
              root
            ) ||
            input
          );
        }
      );

    root
      .querySelectorAll(
        'button:not([disabled]),' +
        '[role="button"],' +
        '[role="option"],' +
        '[tabindex]:not([tabindex="-1"])'
      )
      .forEach(
        el => {
          if (
            el.closest(
              '.bst-season-option'
            ) ||
            el.classList
              .contains(
                'bst-quality-option'
              )
          ) {
            return;
          }

          add(
            el
          );
        }
      );

    return sortVisual(
      uniqueVisible(
        result
      )
    );
  }

  function exactRequestHorizontalTarget(
    direction,
    root
  ) {
    const current =
      extTargets[
        extIndex
      ];

    if (!current) {
      return null;
    }

    const server =
      requestServerField(
        root
      );

    const quality =
      requestQualityField(
        root
      );

    if (
      !server ||
      !quality
    ) {
      return null;
    }

    if (
      direction ===
      'right' &&
      (
        current ===
        server ||
        server.contains?.(
          current
        ) ||
        current.contains?.(
          server
        )
      )
    ) {
      return quality;
    }

    if (
      direction ===
      'left' &&
      (
        current ===
        quality ||
        quality.contains?.(
          current
        ) ||
        current.contains?.(
          quality
        )
      )
    ) {
      return server;
    }

    return null;
  }

  function moveRequest(
    direction,
    root
  ) {
    let next =
      -1;

    if (
      direction ===
      'left' ||
      direction ===
      'right'
    ) {
      const exact =
        exactRequestHorizontalTarget(
          direction,
          root
        );

      next =
        exact
          ?
            extTargets.indexOf(
              exact
            )
          :
            spatialNext(
              direction,
              extTargets,
              extIndex
            );
    } else {
      next =
        spatialNext(
          direction,
          extTargets,
          extIndex
        );
    }

    if (
      next <
      0
    ) {
      return false;
    }

    extIndex =
      next;

    const target =
      extTargets[
        extIndex
      ];

    scrollModalTarget(
      target,
      extRoot
    );

    showFocusElement(target);

    return true;
  }

  function underlyingControl(
    target
  ) {
    if (!target) {
      return null;
    }

    if (
      target.matches(
        'select,input'
      )
    ) {
      return target;
    }

    if (
      target.matches(
        '.bst-season-option'
      )
    ) {
      return (
        target.querySelector(
          '.bst-season-checkbox,' +
          'input[type="checkbox"],' +
          'input[type="radio"]'
        ) ||
        target
      );
    }

    if (
      target.matches(
        'label'
      )
    ) {
      return (
        target.querySelector(
          'input,select'
        ) ||
        target
      );
    }

    return (
      target.querySelector?.(
        'select,' +
        'input[type="checkbox"],' +
        'input[type="radio"]'
      ) ||
      target
    );
  }

  function dispatchValueEvents(
    control
  ) {
    try {
      control.dispatchEvent(
        new Event(
          'input',
          {
            bubbles:
              true
          }
        )
      );
    } catch (_) {}

    try {
      control.dispatchEvent(
        new Event(
          'change',
          {
            bubbles:
              true
          }
        )
      );
    } catch (_) {}
  }

  function enterSelectMode(
    select,
    visualTarget
  ) {
    if (
      !select ||
      select.tagName !==
      'SELECT'
    ) {
      return false;
    }

    selectMode = {
      select,

      visualTarget:
        visualTarget ||
        select,

      originalIndex:
        select.selectedIndex
    };

    showFocusElement(
      visualTarget ||
      select
    );

    return true;
  }

  function handleSelectMode(
    event
  ) {
    const select =
      selectMode?.select;

    if (
      !select ||
      !select.isConnected
    ) {
      selectMode =
        null;

      return false;
    }

    if (select.multiple) {
      const state = selectMode;
      if (state.cursor === undefined) state.cursor = Math.max(0, select.selectedIndex);
      if (isBackKey(event.key)) {
        consume(event);
        selectMode = null;
        showFocusElement(state.visualTarget);
        return true;
      }
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter',' '].includes(event.key)) {
        consume(event);
        if (event.key === 'Enter' || event.key === ' ') {
          const option = select.options[state.cursor];
          if (option && !option.disabled) { option.selected = !option.selected; dispatchValueEvents(select); }
        } else {
          const delta = ['ArrowUp','ArrowLeft'].includes(event.key) ? -1 : 1;
          let next = state.cursor + delta;
          while (next >= 0 && next < select.options.length && select.options[next].disabled) next += delta;
          if (next >= 0 && next < select.options.length) state.cursor = next;
        }
        const option = select.options[state.cursor];
        option?.scrollIntoView({ block: 'nearest' });
        showFocusElement(option || state.visualTarget);
        return true;
      }
      return false;
    }

    if (
      [
        'ArrowUp',
        'ArrowLeft',
        'ArrowDown',
        'ArrowRight'
      ].includes(
        event.key
      )
    ) {
      consume(
        event
      );

      const delta =
        (
          event.key ===
          'ArrowUp' ||
          event.key ===
          'ArrowLeft'
        )
          ? -1
          : 1;

      let next =
        select.selectedIndex;

      do {
        next +=
          delta;
      } while (
        next >=
        0 &&
        next <
        select.options.length &&
        select.options[
          next
        ].disabled
      );

      if (
        next >=
        0 &&
        next <
        select.options.length
      ) {
        select.selectedIndex =
          next;

        dispatchValueEvents(
          select
        );
      }

      showFocusElement(
        selectMode
          .visualTarget ||
        select
      );

      return true;
    }

    if (
      event.key ===
      'Enter' ||
      event.key ===
      ' '
    ) {
      consume(
        event
      );

      dispatchValueEvents(
        select
      );

      selectMode =
        null;

      return true;
    }

    if (
      [
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      consume(
        event
      );

      select.selectedIndex =
        selectMode
          .originalIndex;

      dispatchValueEvents(
        select
      );

      selectMode =
        null;

      return true;
    }

    return false;
  }

  function activateRequestTarget() {
    const target =
      extTargets[
        extIndex
      ];

    if (!target) {
      return false;
    }

    const control =
      underlyingControl(
        target
      );

    if (
      control?.tagName ===
      'SELECT'
    ) {
      return enterSelectMode(
        control,
        target
      );
    }

    if (
      control?.matches?.(
        'input[type="checkbox"],' +
        'input[type="radio"]'
      )
    ) {
      if (
        target !==
        control
      ) {
        return click(
          target
        );
      }

      control.checked =
        !control.checked;

      dispatchValueEvents(
        control
      );

      return true;
    }

    return click(
      target
    );
  }

  function closeModal(
    root
  ) {
    const close =
      root?.querySelector(
        'button[data-filter-close],button[data-profile-close],[data-app-close],' +
        '.bst-quality-close,' +
        '.bst-modal-close,' +
        '.modal-close,' +
        '.btnClose,' +
        '.btnCancel,' +
        '[aria-label="Close"],' +
        '[title="Close"]'
      );

    if (close) return click(close);
    const backdrop = root?.closest('.MuiModal-root')?.querySelector('.MuiBackdrop-root');
    if (backdrop) return click(backdrop);
    if (root?.matches('[role="dialog"],[role="menu"],[role="listbox"]')) {
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      Object.defineProperty(escape, '__jellynavNative', { value: true });
      root.dispatchEvent(escape);
      return true;
    }
    return false;
  }

  // ============================================================
  // DETAILS
  // ============================================================

  function detailRoot() {
    return [
      ...document.querySelectorAll(
        '#itemDetailPage'
      )
    ].find(
      visible
    ) || null;
  }

  function detailActions(
    root
  ) {
    return sortVisual(
      uniqueVisible([
        ...root.querySelectorAll(
          '.mainDetailButtons button,' +
          '.mainDetailButtons a'
        ),

        ...root.querySelectorAll(
          '.je-series-request-more-btn'
          + ',#childrenCollapsible button,#childrenCollapsible select'
          + ',#listChildrenCollapsible button,#listChildrenCollapsible select'
          + ',.detailPageContent .sectionTitleContainer a'
        )
      ])
    );
  }

  function detailMedia(
    root
  ) {
    return uniqueVisible([
      ...root.querySelectorAll(
        '#childrenCollapsible .card[data-type],' +
        '#listChildrenCollapsible .card[data-type],' +
        '#listChildrenCollapsible .listItem[data-type="Season"],' +
        '#listChildrenCollapsible .listItem[data-type="Episode"],' +
        '.moreFromSeasonSection .card[data-type="Episode"],' +
        '.nextUpSection .card[data-type],' +
        '#similarCollapsible .card[data-type],' +
        '.detailVerticalSection .card[data-type],' +
        '.jellyseerr-details-section .jellyseerr-card'
      )
    ]).filter(
      el =>
        !el.closest(
          '#castCollapsible,' +
          '#guestCastCollapsible'
        )
    );
  }

  function detailSimilarCards(
    root
  ) {
    return sortVisual(
      uniqueVisible([
        ...root.querySelectorAll(
          '#similarCollapsible .card[data-type]'
        )
      ])
    );
  }

  function selectFreshDetailTarget(
    root,
    selector
  ) {
    extContext =
      'detail';

    extRoot =
      root;

    extTargets =
      uniqueVisible(
        buildDetailTargets(
          root
        )
      );

    const index =
      extTargets.findIndex(
        selector
      );

    if (
      index < 0
    ) {
      return false;
    }

    extIndex =
      index;

    const target =
      extTargets[
        extIndex
      ];

    scrollDetailTarget(
      target
    );

    showFocusElement(target);

    return true;
  }

  function buildDetailTargets(
    root
  ) {
    rebuildHeaderTargets();

    return [
      ...headerTargets,
      ...detailActions(
        root
      ),
      ...detailMedia(
        root
      )
    ];
  }

  function detailActivationTarget(
    target
  ) {
    if (!target) {
      return null;
    }

    if (
      target.matches(
        'button,' +
        'a[href],' +
        '[role="button"]'
      )
    ) {
      return target;
    }

    return (
      target.querySelector(
        '.cardImageContainer[href],' +
        'a.itemAction[href],' +
        'a[data-action="link"][href],' +
        '.cardImageContainer,' +
        'button.itemAction,' +
        'a[href]'
      ) ||
      target
    );
  }

  function detailPrimaryAction(root) {
    // DOM order does not guarantee that Resume precedes Play.
    for (const selector of [
      '.mainDetailButtons [data-action="resume"],.mainDetailButtons .btnResume',
      '.mainDetailButtons .btnPlay,.mainDetailButtons [data-action="play"]'
    ]) {
      const action = [...root.querySelectorAll(selector)].find(el =>
        visible(el) && !el.matches('[disabled],[aria-disabled="true"]')
      );
      if (action) return action;
    }
    return null;
  }


  function enterDetail(
    root,
    forcePreferred = true
  ) {
    zone =
      'detail';

    const targets =
      buildDetailTargets(
        root
      );

    const primary = detailPrimaryAction(root);

    return setExt(
      'detail', root, targets,
      primary || detailActions(root)[0] || targets[0],
      forcePreferred
    );
  }

  // ============================================================
  // SEARCH
  // ============================================================

  function searchInput() {
    return [
      ...document.querySelectorAll(
        'input[type="search"],' +
        '.searchFields input,' +
        'input.searchInput,' +
        'input.txtSearch,' +
        'input[placeholder*="Search" i],' +
        'input[aria-label*="Search" i]'
      )
    ].find(
      visible
    ) ||
    null;
  }

  function searchPageRoot() {
    if (document.body.classList.contains('dashboardDocument') || /\/(?:mypreferences|userprofile|configuration|plugins|users|devices)/i.test(location.hash)) return null;
    const input =
      searchInput();

    if (!input) {
      return null;
    }

    const hash =
      location.hash
        .toLowerCase();

    if (
      hash.includes(
        'search'
      )
    ) {
      return (
        input.closest(
          '.page'
        ) ||
        document.body
      );
    }

    const rect =
      input.getBoundingClientRect();

    return (
      rect.width >
      250
        ?
          (
            input.closest(
              '.page'
            ) ||
            document.body
          )
        :
          null
    );
  }

  function searchRows(
    root
  ) {
    return buildRowsWithin(
      root
    );
  }

  function writeInputValue(
    input,
    value
  ) {
    if (!input) {
      return;
    }

    const descriptor =
      Object
        .getOwnPropertyDescriptor(
          (
            input.tagName ===
              'TEXTAREA'
              ? HTMLTextAreaElement
              : HTMLInputElement
          ).prototype,
          'value'
        );

    if (
      descriptor?.set
    ) {
      descriptor.set.call(
        input,
        value
      );
    } else {
      input.value =
        value;
    }
  }

  function setSearchInputValue(
    input,
    value,
    dispatchChange = true
  ) {
    if (!input) {
      return;
    }

    writeInputValue(
      input,
      value
    );

    input.dispatchEvent(
      new Event(
        'input',
        {
          bubbles:
            true
        }
      )
    );

    if (
      dispatchChange
    ) {
      input.dispatchEvent(
        new Event(
          'change',
          {
            bubbles:
              true
          }
        )
      );
    }
  }

  function setKeyboardValue(
    value
  ) {
    keyboardValue =
      String(
        value ?? ''
      );

    const input =
      keyboardInput;

    if (
      !input
    ) {
      updateKeyboardPreview();
      return;
    }

    if (
      !keyboardLiveSearch
    ) {
      /*
       * Form/watchlist text fields keep their existing live editing behavior.
       * Jellyfin Search is different: it stays fully local until SEARCH.
       */
      setSearchInputValue(
        input,
        keyboardValue
      );
    }

    updateKeyboardPreview();
  }

  /*
   * Keys JellyNav sends to Jellyfin itself (for example the Enter that runs a
   * search) must not be handled again by JellyNav's own key listener: that
   * reopened the search keyboard right after SEARCH and kept the Enter from
   * reaching Jellyfin.
   */
  function markNative(event) {
    Object.defineProperty(event, '__jellynavNative', { value: true });
    return event;
  }

  function submitSearch(
    input
  ) {
    if (!input) {
      return;
    }

    input.focus();

    for (
      const type of
      [
        'keydown',
        'keyup'
      ]
    ) {
      input.dispatchEvent(
        markNative(new KeyboardEvent(
          type,
          {
            key:
              'Enter',

            code:
              'Enter',

            keyCode:
              13,

            which:
              13,

            bubbles:
              true,

            cancelable:
              true
          }
        ))
      );
    }

    try {
      input.closest(
        'form'
      )?.requestSubmit?.();
    } catch (_) {}

    input.blur();
  }

  const KEYBOARD_LAYOUT = [
    [
      'Q',
      'W',
      'E',
      'R',
      'T',
      'Y',
      'U',
      'I',
      'O',
      'P'
    ],

    [
      'A',
      'S',
      'D',
      'F',
      'G',
      'H',
      'J',
      'K',
      'L'
    ],

    [
      'Z',
      'X',
      'C',
      'V',
      'B',
      'N',
      'M',
      '⌫'
    ],

    [
      'CLEAR',
      'SPACE',
      'SEARCH'
    ]
  ];

  function keyboardButton(
    row,
    column
  ) {
    return (
      keyboardRoot?.querySelector(
        `[data-row="${row}"][data-column="${column}"]`
      ) ||
      null
    );
  }

  function updateKeyboardPreview() {
    const preview =
      keyboardRoot
        ?.querySelector(
          '.jfTvKeyboardPreview'
        );

    if (preview) {
      preview.textContent =
        keyboardValue ||
        'Search';
    }
  }

  function showKeyboardFocus() {
    const button =
      keyboardButton(
        keyboardRow,
        keyboardColumn
      );

    if (button) {
      showFocusElement(
        button
      );
    }
  }

  function closeKeyboard(
    submit = false
  ) {
    const input =
      keyboardInput;

    const formContext =
      keyboardFormContext;

    const liveSearch =
      keyboardLiveSearch;

    const watchlistInput =
      input?.closest?.(
        '#jws3-overlay,' +
        '.jws3-dialog'
      );

    if (
      liveSearch &&
      submit &&
      input
    ) {
      /*
       * Search typing is isolated from Jellyfin until the explicit SEARCH
       * button. Commit the complete query exactly once here.
       */
      setSearchInputValue(
        input,
        keyboardValue,
        true
      );
    }

    clearTimeout(
      keyboardSearchTimer
    );

    keyboardSearchTimer =
      null;

    keyboardRoot
      ?.remove();

    keyboardRoot =
      null;

    keyboardInput =
      null;

    keyboardFormContext =
      false;

    keyboardLiveSearch =
      false;

    keyboardValue =
      '';

    keyboardRow =
      0;

    keyboardColumn =
      0;

    if (
      submit &&
      input
    ) {
      if (
        watchlistInput ||
        formContext
      ) {
        dispatchValueEvents(
          input
        );
      } else if (
        liveSearch
      ) {
        const before = searchResultsSignature();
        submitSearch(
          input
        );
        selectSearchResultsWhenReady(before);
      } else {
        submitSearch(
          input
        );
      }
    }

    setTimeout(
      () => {
        if (formContext) {
          resolveContext();
          const index =
            extTargets.indexOf(
              input
            );

          if (
            index >= 0
          ) {
            extIndex =
              index;
          }

          if (
            input?.isConnected
          ) {
            showFocusElement(
              input
            );
          }

          return;
        }

        if (
          input &&
          watchlistInput &&
          visible(
            input
          )
        ) {
          const layer =
            watchlistLayer();

          if (layer) {
            enterWatchlistLayer(
              layer,
              input
            );

            return;
          }
        }

        const liveInput =
          input?.isConnected
            ? input
            : searchInput();

        if (
          liveInput &&
          visible(
            liveInput
          )
        ) {
          zone =
            'search';

          scrollSearchToTop(
            liveInput,
            searchPageRoot()
          );
        } else {
          resolveContext();
        }
      },
      50
    );
  }

  /*
   * After SEARCH, move the selection onto the first result once Jellyfin shows
   * the new results, the same place Down from the search box goes. Skipped if
   * the user presses any key first, or if nothing new appears within 4 s.
   */
  function searchResultsSignature() {
    try {
      return searchRows(searchPageRoot())
        .flatMap(row => row.cards.slice(0, 3).map(card => card.dataset?.id || card.textContent?.trim() || ''))
        .join('|');
    } catch (_) {
      return '';
    }
  }

  function selectSearchResultsWhenReady(before) {
    clearTimeout(searchResultsTimer);
    const keysAtSubmit = keyPressCount;
    const started = Date.now();
    const check = () => {
      searchResultsTimer = null;
      if (keyPressCount !== keysAtSubmit || keyboardRoot || zone !== 'search') return;
      const root = searchPageRoot();
      const found = root ? searchRows(root) : [];
      const fresh = found.length && searchResultsSignature() !== before;
      const waitedLong = found.length && Date.now() - started > 1500;
      if (fresh || waitedLong) {
        rows = found;
        rowIndex = 0;
        cardIndex = 0;
        zone = 'search-results';
        selectRow(0, 0);
        return;
      }
      if (Date.now() - started < 4000) searchResultsTimer = setTimeout(check, 150);
    };
    searchResultsTimer = setTimeout(check, 200);
  }

  function applyKeyboardKey(
    key
  ) {
    if (
      !keyboardInput &&
      !keyboardLiveSearch
    ) {
      return;
    }

    if (
      key ===
      'SEARCH'
    ) {
      closeKeyboard(
        true
      );

      return;
    }

    if (
      key ===
      'CLEAR'
    ) {
      setKeyboardValue(
        ''
      );

      return;
    }

    if (
      key ===
      'SPACE'
    ) {
      setKeyboardValue(
        `${keyboardValue} `
      );

      return;
    }

    if (
      key ===
      '⌫'
    ) {
      const characters =
        Array.from(
          keyboardValue
        );

      characters.pop();

      setKeyboardValue(
        characters.join('')
      );

      return;
    }

    setKeyboardValue(
      `${keyboardValue}${key.toLowerCase()}`
    );
  }

  function openKeyboard(
    input
  ) {
    if (
      !input ||
      keyboardRoot
    ) {
      return;
    }

    keyboardInput =
      input;

    keyboardFormContext =
      [
        'settings',
        'native-dialog',
        'request-form'
      ].includes(
        extContext
      );

    const watchlistInput =
      !!input.closest?.(
        '#jws3-overlay,' +
        '.jws3-dialog'
      );

    keyboardLiveSearch =
      !keyboardFormContext &&
      !watchlistInput &&
      (
        input ===
          searchInput() ||
        input.matches?.(
          'input[type="search"],' +
          'input.searchInput,' +
          'input.txtSearch'
        ) ||
        !!input.closest?.(
          '.searchFields'
        )
      );

    keyboardValue =
      input.value ||
      '';

    clearTimeout(
      keyboardSearchTimer
    );

    keyboardSearchTimer =
      null;

    keyboardRoot =
      document.createElement(
        'div'
      );

    keyboardRoot.id =
      '__jf_tv_keyboard__';

    const panel =
      document.createElement(
        'div'
      );

    panel.className =
      'jfTvKeyboardPanel';

    const preview =
      document.createElement(
        'div'
      );

    preview.className =
      'jfTvKeyboardPreview';

    preview.textContent =
      keyboardValue ||
      'Search';

    panel.appendChild(
      preview
    );

    KEYBOARD_LAYOUT.forEach(
      (
        items,
        rowNumber
      ) => {
        const row =
          document.createElement(
            'div'
          );

        row.className =
          'jfTvKeyboardRow';

        items.forEach(
          (
            key,
            columnNumber
          ) => {
            const button =
              document.createElement(
                'button'
              );

            button.type =
              'button';

            button.textContent =
              key ===
                'SEARCH' &&
              keyboardFormContext
                ? 'DONE'
                : key;

            button.dataset.key =
              key;

            button.dataset.row =
              String(
                rowNumber
              );

            button.dataset.column =
              String(
                columnNumber
              );

            if (
              [
                'CLEAR',
                'SEARCH'
              ].includes(
                key
              )
            ) {
              button.dataset.wide =
                'true';
            }

            if (
              key ===
              'SPACE'
            ) {
              button.dataset.space =
                'true';
            }

            button.addEventListener(
              'click',
              () => {
                applyKeyboardKey(
                  key
                );
              }
            );

            row.appendChild(
              button
            );
          }
        );

        panel.appendChild(
          row
        );
      }
    );

    keyboardRoot.appendChild(
      panel
    );

    document.body.appendChild(
      keyboardRoot
    );

    keyboardRow =
      0;

    keyboardColumn =
      0;

    zone =
      'keyboard';

    showKeyboardFocus();
  }

  function moveKeyboard(
    direction
  ) {
    if (!keyboardRoot) {
      return;
    }

    const currentRow =
      KEYBOARD_LAYOUT[
        keyboardRow
      ];

    if (
      direction ===
      'left'
    ) {
      keyboardColumn =
        Math.max(
          0,
          keyboardColumn -
          1
        );
    } else if (
      direction ===
      'right'
    ) {
      keyboardColumn =
        Math.min(
          currentRow.length -
          1,
          keyboardColumn +
          1
        );
    } else if (
      direction ===
      'up' &&
      keyboardRow >
      0
    ) {
      const relative =
        currentRow.length >
        1
          ?
            keyboardColumn /
            (
              currentRow.length -
              1
            )
          :
            0;

      keyboardRow--;

      keyboardColumn =
        Math.round(
          relative *
          (
            KEYBOARD_LAYOUT[
              keyboardRow
            ].length -
            1
          )
        );
    } else if (
      direction ===
      'down' &&
      keyboardRow <
      KEYBOARD_LAYOUT.length -
      1
    ) {
      const relative =
        currentRow.length >
        1
          ?
            keyboardColumn /
            (
              currentRow.length -
              1
            )
          :
            0;

      keyboardRow++;

      keyboardColumn =
        Math.round(
          relative *
          (
            KEYBOARD_LAYOUT[
              keyboardRow
            ].length -
            1
          )
        );
    }

    showKeyboardFocus();
  }

  function handleKeyboard(
    event
  ) {
    if (
      [
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      consume(
        event
      );

      closeKeyboard(
        false
      );

      return true;
    }

    if (
      event.key ===
      'ArrowLeft'
    ) {
      consume(
        event
      );

      moveKeyboard(
        'left'
      );

      return true;
    }

    if (
      event.key ===
      'ArrowRight'
    ) {
      consume(
        event
      );

      moveKeyboard(
        'right'
      );

      return true;
    }

    if (
      event.key ===
      'ArrowUp'
    ) {
      consume(
        event
      );

      moveKeyboard(
        'up'
      );

      return true;
    }

    if (
      event.key ===
      'ArrowDown'
    ) {
      consume(
        event
      );

      moveKeyboard(
        'down'
      );

      return true;
    }

    if (
      event.key ===
      'Enter' ||
      event.key ===
      ' '
    ) {
      consume(
        event
      );

      const button =
        keyboardButton(
          keyboardRow,
          keyboardColumn
        );

      if (button) {
        applyKeyboardKey(
          button.dataset
            .key
        );
      }

      return true;
    }

    return false;
  }

  function handleSearch(
    event,
    root
  ) {
    const input =
      searchInput();

    if (!input) {
      return false;
    }

    if (
      zone ===
      'header'
    ) {
      return handleHeader(
        event
      );
    }

    if (
      [
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      rebuildHeaderTargets();

      const back =
        headerTargets.find(
          el =>
            el.classList
              .contains(
                'headerBackButton'
              ) ||
            /^back$/i.test(
              el.getAttribute(
                'aria-label'
              ) ||
              ''
            ) ||
            /^back$/i.test(
              el.getAttribute(
                'title'
              ) ||
              ''
            )
        );

      if (back) {
        consume(
          event
        );

        click(
          back
        );

        settleAfterHeaderActivation(
          back
        );

        return true;
      }

      return false;
    }

    if (
      zone ===
      'search-results'
    ) {
      rows =
        searchRows(
          root
        );

      if (
        !rows.length
      ) {
        zone =
          'search';

        scrollSearchToTop(
          input,
          root
        );

        return true;
      }

      if (
        event.key ===
        'ArrowLeft'
      ) {
        consume(
          event
        );

        moveCardHorizontal(
          'left'
        );

        return true;
      }

      if (
        event.key ===
        'ArrowRight'
      ) {
        consume(
          event
        );

        moveCardHorizontal(
          'right'
        );

        return true;
      }

      if (
        event.key ===
        'ArrowUp'
      ) {
        consume(
          event
        );

        if (
          rowIndex ===
          0
        ) {
          zone =
            'search';

          scrollSearchToTop(
            input,
            root
          );
        } else {
          selectVerticalRow(
            rowIndex -
              1
          );
        }

        return true;
      }

      if (
        event.key ===
        'ArrowDown'
      ) {
        consume(
          event
        );

        if (
          rowIndex <
          rows.length -
          1
        ) {
          selectVerticalRow(
            rowIndex +
              1
          );
        }

        return true;
      }

      if (
        event.key ===
        'Enter' ||
        event.key ===
        ' '
      ) {
        consume(
          event
        );

        activateCurrentCard();

        return true;
      }

      return false;
    }

    if (
      event.key ===
      'ArrowUp'
    ) {
      consume(
        event
      );

      scrollSearchToTop(
        input,
        root
      );

      enterHeader(
        false
      );

      const backIndex =
        headerTargets.findIndex(
          el =>
            el.classList
              .contains(
                'headerBackButton'
              ) ||
            /^back$/i.test(
              el.getAttribute(
                'aria-label'
              ) ||
              ''
            ) ||
            /^back$/i.test(
              el.getAttribute(
                'title'
              ) ||
              ''
            )
        );

      if (
        backIndex >=
        0
      ) {
        headerIndex =
          backIndex;

        showFocusElement(
          headerTargets[
            headerIndex
          ]
        );
      }

      return true;
    }

    if (
      event.key ===
      'Enter' ||
      event.key ===
      ' '
    ) {
      consume(
        event
      );

      zone =
        'search';

      openKeyboard(
        input
      );

      return true;
    }

    if (
      event.key ===
      'ArrowDown'
    ) {
      const foundRows =
        searchRows(
          root
        );

      if (
        foundRows.length
      ) {
        consume(
          event
        );

        rows =
          foundRows;

        rowIndex =
          0;

        cardIndex =
          0;

        zone =
          'search-results';

        selectRow(
          0,
          0
        );

        return true;
      }
    }

    return false;
  }

  // ============================================================
  // PLAYER
  // ============================================================

  function playerPage() {
    const onVideoRoute = /#\/video(?:$|\?)/.test(location.hash);
    if (location.hash.startsWith('#/home')) return null;
    const page = document.querySelector('#videoOsdPage');
    if (page?.isConnected && (onVideoRoute ||
      (visible(page) && activeVisiblePage() === page))) return page;
    const video = document.querySelector('video.htmlvideoplayer,video');
    if (video?.isConnected && onVideoRoute) {
      return page || video.closest('.page') || document.body;
    }
    return null;
  }

  function enhancedPauseScreen() {
    const overlay = document.querySelector('#pause-screen-overlay');
    return overlay?.getAttribute('aria-hidden') === 'false' && visible(overlay)
      ? overlay : null;
  }

  function activePlayerVideo(page) {
    return uniqueVisible([
      ...document.querySelectorAll('.videoPlayerContainer video,video.htmlvideoplayer'),
      ...page.querySelectorAll('video')
    ])[0] || null;
  }

  function dismissEnhancedPauseScreen(root, dismissed = true) {
    const instance = window.JellyfinEnhanced?.pauseScreenInstance;
    if (instance?.overlay === root && typeof instance.hideOverlay === 'function') {
      instance.hideOverlay(dismissed);
      return true;
    }
    return click(root?.querySelector('#pause-screen-close-btn'));
  }

  function togglePlayerPlayback(page, resumeOnly = false) {
    const video = activePlayerVideo(page);
    if (!video || video.ended) return false;
    hideFocus();
    if (!video.paused && !resumeOnly) {
      video.pause();
      scheduleContextRefresh(80);
    } else if (video.paused) {
      // Use the same media API as Enhanced's own Enter handler. Jellyfin
      // still receives pause/play events and reports playback state normally.
      try {
        Promise.resolve(video.play()).then(() => {
          const overlay = enhancedPauseScreen();
          if (overlay) dismissEnhancedPauseScreen(overlay, false);
          scheduleContextRefresh(80);
        }).catch(error => console.warn('[JellyNav] Resume failed:', error));
      } catch (error) {
        console.warn('[JellyNav] Resume failed:', error);
      }
    } else {
      // A play event may already have resumed the video before key release.
      const overlay = enhancedPauseScreen();
      if (overlay) dismissEnhancedPauseScreen(overlay, false);
      scheduleContextRefresh(80);
    }
    return true;
  }

  function handleEnhancedPauseScreen(event, root) {
    if (!['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'Escape', 'BrowserBack', 'GoBack'].includes(event.key)) return false;
    consume(event);
    const page = playerPage();
    if (event.key === 'Enter' || event.key === ' ') {
      if (page) togglePlayerPlayback(page, true);
    } else {
      // Dismiss through Enhanced so its timer and focus trap are released.
      // The video remains paused; Back dismisses this screen before exit.
      dismissEnhancedPauseScreen(root);
      keepPlayerOsdAlive();
      scheduleContextRefresh(80);
    }
    return true;
  }

  function playerBottomElement(
    page
  ) {
    return (
      page?.querySelector(
        '.videoOsdBottom-maincontrols'
      ) ||
      page?.querySelector(
        '.videoOsdBottom'
      ) ||
      null
    );
  }

  function nativePlayerOsdCommand(
    command = 'info'
  ) {
    try {
      window.dispatchEvent(
        new CustomEvent(
          'command',
          {
            detail: {
              command
            },

            bubbles:
              true,

            cancelable:
              true,

            composed:
              true
          }
        )
      );

      return true;
    } catch (error) {
      console.warn(
        '[JellyNav] Native Jellyfin OSD command failed:',
        error
      );

      return false;
    }
  }

  function playerSleeping(
    page
  ) {
    if (!page) {
      return false;
    }

    const bottom =
      playerBottomElement(
        page
      );

    if (!bottom) {
      return true;
    }

    if (
      bottom.classList
        .contains(
          'hide'
        ) ||
      bottom.classList
        .contains(
          'videoOsdBottom-hidden'
        )
    ) {
      return true;
    }

    const rect =
      bottom.getBoundingClientRect();

    const style =
      getComputedStyle(
        bottom
      );

    return (
      style.display ===
      'none' ||
      style.visibility ===
      'hidden' ||
      Number(
        style.opacity ||
        1
      ) ===
      0 ||
      rect.width <=
      2 ||
      rect.height <=
      2
    );
  }

  function playerBottomControls(
    page
  ) {
    const controls =
      uniqueVisible([
        ...(
          page ||
          document
        ).querySelectorAll(
          '.videoOsdBottom button:not([disabled]),' +
          '.osdControls button:not([disabled])'
        )
      ]);

    const left =
      new Map(
        controls.map(
          control => [
            control,
            control.getBoundingClientRect()
              .left
          ]
        )
      );

    return controls.sort(
      (a, b) =>
        left.get(a) -
        left.get(b)
    );
  }

  function playerTopControls(
    page
  ) {
    const controls =
      uniqueVisible([
        ...page.querySelectorAll(
          '.osdHeader button:not([disabled])'
        )
      ]);

    const left =
      new Map(
        controls.map(
          control => [
            control,
            control.getBoundingClientRect()
              .left
          ]
        )
      );

    return controls.sort(
      (a, b) =>
        left.get(a) -
        left.get(b)
    );
  }

  function playerSegmentSkipButton() {
    /*
     * Jellyfin 12 renders media-segment prompts as a global body-level
     * .skip-button. Intro Skipper mirrors Intro, Recap, Preview and Outro
     * segments into Jellyfin MediaSegments, so one selector covers every
     * current Intro Skipper prompt without relying on translated button text.
     */
    return [
      ...document.querySelectorAll(
        '.skip-button:not([disabled])'
      )
    ].find(
      button =>
        visible(
          button
        ) &&
        !button.classList.contains(
          'skip-button-hidden'
        ) &&
        !button.classList.contains(
          'hide'
        )
    ) || null;
  }

  function playerUpNextControls() {
    /*
     * Jellyfin intentionally suppresses a final Outro skip prompt when its
     * Up Next dialog is expected. That dialog provides Start Now
     * (.btnStartNow) and Hide (.btnHide).
     */
    const root =
      [
        ...document.querySelectorAll(
          '.upNextDialog'
        )
      ].find(
        candidate =>
          visible(
            candidate
          ) &&
          !candidate.classList.contains(
            'upNextDialog-hidden'
          ) &&
          !candidate.classList.contains(
            'hide'
          )
      );

    if (!root) {
      return [];
    }

    return uniqueVisible([
      ...root.querySelectorAll(
        '.btnStartNow:not([disabled]),' +
        '.btnHide:not([disabled])'
      )
    ]);
  }

  function playerActionControls(
    page
  ) {
    if (!page) {
      return [];
    }

    const skip =
      playerSegmentSkipButton();

    if (skip) {
      return [
        skip
      ];
    }

    return playerUpNextControls();
  }

  function playerSlider(
    page
  ) {
    const slider =
      page?.querySelector(
        '.osdPositionSlider'
      );

    return (
      slider &&
      visible(
        slider
      )
        ? slider
        : null
    );
  }

  function findPlayerPauseIndex(
    controls
  ) {
    return controls.findIndex(
      button =>
        button.matches(
          '.btnPause,' +
          '.btnPlay'
        ) ||
        /^(pause|play)$/i
          .test(
            button.getAttribute(
              'aria-label'
            ) ||
            ''
          ) ||
        /^(pause|play)(\s|\()/i
          .test(
            button.getAttribute(
              'title'
            ) ||
            ''
          )
    );
  }

  function wakePlayer(
    page
  ) {
    hideFocus();

    nativePlayerOsdCommand(
      'select'
    );

    clearTimeout(
      playerWakeTimer
    );

    playerWakeTimer =
      setTimeout(
        () => {
          const live =
            playerPage();

          if (!live) {
            return;
          }

          ensurePlayerObserver(
            live
          );

          if (
            playerSleeping(
              live
            )
          ) {
            nativePlayerOsdCommand(
              'select'
            );
          }

          requestAnimationFrame(
            () => {
              const controls =
                playerBottomControls(
                  live
                );

              const pauseIndex =
                findPlayerPauseIndex(
                  controls
                );

              playerBottomIndex =
                pauseIndex >=
                0
                  ? pauseIndex
                  : 0;

              playerLane =
                'bottom';

              showPlayerFocus();
            }
          );
        },
        40
      );
  }

  function keepPlayerOsdAlive() {
    nativePlayerOsdCommand(
      'info'
    );
  }

  function showPlayerFocus() {
    const page =
      playerPage();

    const sleepingActions =
      page &&
      playerLane ===
        'action'
        ? playerActionControls(
            page
          )
        : [];

    /*
     * Up Next and segment-skip prompts can remain visible while Jellyfin's
     * normal OSD is sleeping. Keep JellyNav focus alive for those transient
     * actions instead of hiding it with the OSD.
     */
    if (
      !page ||
      (
        playerSleeping(
          page
        ) &&
        !sleepingActions.length
      )
    ) {
      hideFocus();

      return;
    }

    if (
      playerLane ===
      'action'
    ) {
      const actions =
        sleepingActions.length
          ? sleepingActions
          : playerActionControls(
              page
            );

      if (!actions.length) {
        playerLane =
          'bottom';

        showPlayerFocus();
        return;
      }

      playerActionIndex =
        Math.max(
          0,
          Math.min(
            playerActionIndex,
            actions.length -
              1
          )
        );

      showFocusElement(
        actions[
          playerActionIndex
        ]
      );

      return;
    }

    if (
      playerLane ===
      'progress'
    ) {
      const slider =
        playerSlider(
          page
        );

      showFocusElement(
        slider?.closest(
          '.sliderContainer'
        ) ||
        slider
      );

      return;
    }

    const controls =
      playerLane ===
      'top'
        ?
          playerTopControls(
            page
          )
        :
          playerBottomControls(
            page
          );

    if (
      !controls.length
    ) {
      hideFocus();

      return;
    }

    if (
      playerLane ===
      'top'
    ) {
      playerTopIndex =
        Math.max(
          0,
          Math.min(
            playerTopIndex,
            controls.length -
            1
          )
        );

      showFocusElement(
        controls[
          playerTopIndex
        ]
      );
    } else {
      playerBottomIndex =
        Math.max(
          0,
          Math.min(
            playerBottomIndex,
            controls.length -
            1
          )
        );

      showFocusElement(
        controls[
          playerBottomIndex
        ]
      );
    }
  }

  function enterPlayer(
    page
  ) {
    /*
     * The outgoing Details/Home DOM can remain visible underneath Jellyfin's
     * player while the video is still loading. Hide our previous navigation
     * ring immediately on player entry; only the player's own OSD may reveal
     * focus again once its controls are actually visible.
     */
    hideFocus();

    zone =
      'player';

    ensurePlayerObserver(
      page
    );

    if (
      playerSleeping(
        page
      )
    ) {
      hideFocus();

      return true;
    }

    const controls =
      playerBottomControls(
        page
      );

    const pauseIndex =
      findPlayerPauseIndex(
        controls
      );

    playerBottomIndex =
      pauseIndex >=
      0
        ? pauseIndex
        : 0;

    playerLane =
      'bottom';

    showPlayerFocus();

    return true;
  }

  function formatPlayerScrubTime(
    seconds
  ) {
    seconds =
      Math.max(
        0,
        Math.round(
          Number(seconds) ||
            0
        )
      );

    const hours =
      Math.floor(
        seconds /
          3600
      );

    const minutes =
      Math.floor(
        (
          seconds %
          3600
        ) /
          60
      );

    const secs =
      seconds %
      60;

    return hours >
      0
      ? [
          hours,
          String(
            minutes
          ).padStart(
            2,
            '0'
          ),
          String(
            secs
          ).padStart(
            2,
            '0'
          )
        ].join(
          ':'
        )
      : [
          minutes,
          String(
            secs
          ).padStart(
            2,
            '0'
          )
        ].join(
          ':'
        );
  }

  function paintPlayerScrubPreview() {
    if (
      playerScrubPreviewPercent ==
        null
    ) {
      return;
    }

    const page =
      playerPage();

    const slider =
      playerScrubSlider &&
      playerScrubSlider.isConnected
        ? playerScrubSlider
        : playerSlider(
            page
          );

    const video =
      page
        ? activePlayerVideo(
            page
          )
        : null;

    if (
      !slider ||
      !video ||
      !Number.isFinite(
        video.duration
      ) ||
      video.duration <=
        0
    ) {
      return;
    }

    playerScrubSlider =
      slider;

    slider.value =
      String(
        playerScrubPreviewPercent
      );

    try {
      slider.dispatchEvent(
        new Event(
          'input',
          {
            bubbles:
              true
          }
        )
      );
    } catch (_) {}

    const previewSeconds =
      video.duration *
      playerScrubPreviewPercent /
      100;

    const positionText =
      page.querySelector(
        '.osdPositionText'
      );

    if (positionText) {
      positionText.textContent =
        formatPlayerScrubTime(
          previewSeconds
        );
    }
  }

  function beginPlayerScrubPreview(
    direction
  ) {
    const page =
      playerPage();

    const slider =
      playerSlider(
        page
      );

    const video =
      page
        ? activePlayerVideo(
            page
          )
        : null;

    if (
      !slider ||
      !video ||
      !Number.isFinite(
        video.duration
      ) ||
      video.duration <=
        0
    ) {
      return false;
    }

    playerScrubDirection =
      direction;

    playerScrubStartedAt =
      Date.now();

    playerScrubRepeats =
      0;

    playerScrubSlider =
      slider;

    const livePercent =
      (
        Number.isFinite(
          video.currentTime
        )
          ? video.currentTime /
            video.duration *
            100
          : Number(
              slider.value
            )
      );

    playerScrubPreviewPercent =
      Math.max(
        0,
        Math.min(
          100,
          Number.isFinite(
            livePercent
          )
            ? livePercent
            : 0
        )
      );

    clearInterval(
      playerScrubPreviewTimer
    );

    /*
     * Jellyfin's timeupdate loop repaints the OSD from the real playback
     * position while a seek is only being previewed. Re-assert the preview
     * briefly so the thumb and timestamp remain visibly attached to the remote.
     */
    playerScrubPreviewTimer =
      setInterval(
        paintPlayerScrubPreview,
        80
      );

    return true;
  }

  function scrubPlayer(
    direction
  ) {
    const page =
      playerPage();

    const video =
      page
        ? activePlayerVideo(
            page
          )
        : null;

    if (
      !video ||
      !Number.isFinite(
        video.duration
      ) ||
      video.duration <=
        0
    ) {
      return false;
    }

    if (
      playerScrubDirection !==
        direction ||
      playerScrubPreviewPercent ==
        null
    ) {
      if (
        !beginPlayerScrubPreview(
          direction
        )
      ) {
        return false;
      }
    }

    const heldFor =
      Date.now() -
      playerScrubStartedAt;

    const seconds =
      heldFor >=
        4000
        ? 60
        :
      heldFor >=
        2500
        ? 30
        :
      heldFor >=
        1200
        ? 20
        : 10;

    playerScrubRepeats++;

    const deltaPercent =
      seconds /
      video.duration *
      100 *
      (
        direction ===
          'left'
          ? -1
          : 1
      );

    playerScrubPreviewPercent =
      Math.max(
        0,
        Math.min(
          100,
          playerScrubPreviewPercent +
            deltaPercent
        )
      );

    keepPlayerOsdAlive();

    paintPlayerScrubPreview();

    return true;
  }

  function commitPlayerScrub() {
    const slider =
      playerScrubSlider &&
      playerScrubSlider.isConnected
        ? playerScrubSlider
        : playerSlider(
            playerPage()
          );

    if (
      slider &&
      playerScrubPreviewPercent !=
        null
    ) {
      slider.value =
        String(
          playerScrubPreviewPercent
        );

      try {
        /*
         * Jellyfin's native OSD handles this event with
         * playbackManager.seekPercent(), so one final commit works for direct
         * play, transcoding and SyncPlay.
         */
        slider.dispatchEvent(
          new Event(
            'change',
            {
              bubbles:
                true
            }
          )
        );
      } catch (_) {}
    }

    resetPlayerScrub();
  }

  function resetPlayerScrub() {
    clearInterval(
      playerScrubPreviewTimer
    );

    playerScrubPreviewTimer =
      null;

    playerScrubDirection =
      null;

    playerScrubStartedAt =
      0;

    playerScrubRepeats =
      0;

    playerScrubPreviewPercent =
      null;

    playerScrubSlider =
      null;
  }

  function restoreFocusAfterBackNavigation(
    departingRoot
  ) {
    const token =
      ++backFocusRestoreToken;

    const settle =
      attempt => {
        if (
          token !==
          backFocusRestoreToken
        ) {
          return;
        }

        if (
          departingRoot &&
          departingRoot.isConnected &&
          visible(
            departingRoot
          )
        ) {
          if (attempt < 20) {
            setTimeout(
              () =>
                settle(
                  attempt + 1
                ),
              100
            );
          }

          return;
        }

        const details =
          detailRoot();

        if (details) {
          resetTransientNavigationState(
            'route-reset'
          );

          detailFocusRoot =
            details;

          detailPrimaryPending =
            true;

          enterDetail(
            details,
            true
          );

          detailPrimaryPending =
            false;

          maintainScopedObservers();

          return;
        }

        if (
          (
            !location.hash ||
            location.hash.startsWith(
              '#/home'
            )
          ) &&
          !playerPage() &&
          !searchPageRoot() &&
          !nativeLibraryPageRoot() &&
          !drawerOpen()
        ) {
          resetTransientNavigationState(
            'route-reset'
          );

          beginHomePreferredFocus();
          maintainScopedObservers();

          return;
        }

        const context =
          resolveContext();

        if (
          context.type !==
            'player' &&
          context.root !==
            departingRoot
        ) {
          maintainScopedObservers();

          return;
        }

        if (attempt < 20) {
          setTimeout(
            () =>
              settle(
                attempt + 1
              ),
            100
          );
        }
      };

    setTimeout(
      () =>
        settle(0),
      60
    );
  }

  function restoreParentMainTabAfterBackNavigation(
    departingRoot
  ) {
    if (homeOrigin) {
      homeReturnPending = true;
      // The route handler restores once Home is mounted. Never move its tab
      // or scroll position while the departing details page is fading out.
      return;
    }
    const token =
      ++backFocusRestoreToken;

    const settle =
      attempt => {
        if (
          token !==
          backFocusRestoreToken
        ) {
          return;
        }

        if (
          departingRoot &&
          departingRoot.isConnected &&
          visible(
            departingRoot
          )
        ) {
          if (
            attempt <
            20
          ) {
            setTimeout(
              () =>
                settle(
                  attempt + 1
                ),
              100
            );
          }

          return;
        }

        if (
          focusMainTab(
            parentMainTabKey,
            true
          )
        ) {
          maintainScopedObservers();

          return;
        }

        if (
          attempt <
          20
        ) {
          setTimeout(
            () =>
              settle(
                attempt + 1
              ),
            100
          );
        }
      };

    setTimeout(
      () =>
        settle(0),
      60
    );
  }

  function exitPlayer(
    restoreFocus = true
  ) {
    const departingRoot =
      playerPage();

    removePlayerLaunchShield();

    clearTimeout(
      playerWakeTimer
    );

    disconnectPlayerObserver();

    hideFocus();

    const back =
      document.querySelector(
        '#videoOsdPage .headerBackButton,' +
        '#videoOsdPage button[aria-label="Back"],' +
        '#videoOsdPage button[title="Back"],' +
        '.headerBackButton'
      );

    if (
      back &&
      back.isConnected
    ) {
      click(
        back
      );

      if (restoreFocus) {
        restoreFocusAfterBackNavigation(
          departingRoot
        );
      }

      return true;
    }

    window.history.back();

    if (restoreFocus) {
      restoreFocusAfterBackNavigation(
        departingRoot
      );
    }

    return true;
  }

  // ============================================================
  // DRAWER
  // ============================================================

  function mainDrawer() {
    return document.querySelector(
      '.mainDrawer'
    );
  }

  function drawerOpen() {
    const root =
      mainDrawer();

    if (!root || !visible(root)) {
      return false;
    }

    const rect =
      root.getBoundingClientRect();

    /*
     * Closed Jellyfin drawers remain rendered off-screen. In the
     * captured Jellyfin 12 DOM the closed drawer ended at x=-16.
     * Requiring a meaningful portion inside the viewport avoids
     * treating that off-screen drawer as open.
     */
    return (
      rect.right > 60 &&
      rect.left < innerWidth &&
      rect.bottom > 60
    );
  }

  function drawerTargets() {
    const root =
      mainDrawer();

    if (!root) {
      return [];
    }

    return sortVisual(
      uniqueVisible([
        ...root.querySelectorAll(
          '.jellyfinEnhancedSection .je-nav-downloads-item,' +
          '.jellyfinEnhancedSection .je-nav-calendar-item,' +
          '.pluginMenuOptions [data-itemid="Jellyfin.Plugin.JellyfinEnhanced.DownloadsPage"],' +
          '.pluginMenuOptions [data-itemid="Jellyfin.Plugin.JellyfinEnhanced.CalendarPage"],' +
          '.libraryMenuOptions .navMenuOption,' +
          '.adminMenuOptions .navMenuOption[data-itemid="dashboard"],' +
          '.adminMenuOptions .lnkManageServer[href="#/dashboard"]'
        )
      ]).filter(
        el =>
          !el.matches(
            '[disabled],[aria-disabled="true"]'
          )
      )
    );
  }

  function enterDrawer(
    preferSelected = true
  ) {
    const targets =
      drawerTargets();

    if (!targets.length) {
      return false;
    }

    if (preferSelected) {
      const selected =
        targets.findIndex(
          el =>
            el.classList.contains(
              'navMenuOption-selected'
            ) ||
            el.getAttribute(
              'aria-current'
            ) === 'page'
        );

      if (selected >= 0) {
        drawerIndex = selected;
      }
    }

    drawerIndex =
      Math.max(
        0,
        Math.min(
          drawerIndex,
          targets.length - 1
        )
      );

    zone = 'drawer';

    const target =
      targets[
        drawerIndex
      ];

    target.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'instant'
    });

    requestAnimationFrame(
      () =>
        showFocusElement(
          target
        )
    );

    return true;
  }

  function closeDrawer() {
    const button =
      document.querySelector(
        '.mainDrawerButton'
      );

    if (button) {
      click(button);
      return true;
    }

    return false;
  }

  function handleDrawer(
    event
  ) {
    if (
      ![
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Enter',
        ' ',
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    consume(event);

    const targets =
      drawerTargets();

    if (!targets.length) {
      return true;
    }

    drawerIndex =
      Math.max(
        0,
        Math.min(
          drawerIndex,
          targets.length - 1
        )
      );

    if (
      event.key === 'Escape' ||
      event.key === 'BrowserBack' ||
      event.key === 'GoBack' ||
      event.key === 'ArrowLeft'
    ) {
      closeDrawer();
      setTimeout(
        resolveContext,
        120
      );
      return true;
    }

    if (event.key === 'ArrowUp') {
      drawerIndex =
        Math.max(
          0,
          drawerIndex - 1
        );
    } else if (
      event.key === 'ArrowDown'
    ) {
      drawerIndex =
        Math.min(
          targets.length - 1,
          drawerIndex + 1
        );
    } else if (
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      click(
        targets[
          drawerIndex
        ]
      );

      setTimeout(
        () => {
          resetTransientNavigationState(
            'route-reset'
          );
          clearNativeLibraryState();
          resolveContext();
        },
        180
      );

      return true;
    }

    const target =
      targets[
        drawerIndex
      ];

    target.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'instant'
    });

    requestAnimationFrame(
      () =>
        showFocusElement(
          target
        )
    );

    return true;
  }

  // ============================================================
  // NATIVE JELLYFIN LIBRARIES
  // ============================================================

  function activeVisiblePage() {
    const pages =
      document.querySelectorAll(
        '.page'
      );

    for (
      let index =
        pages.length - 1;
      index >= 0;
      index--
    ) {
      if (
        visible(
          pages[
            index
          ]
        )
      ) {
        return pages[
          index
        ];
      }
    }

    return null;
  }

  function nativeLibraryPageRoot() {
    if (drawerOpen()) {
      return null;
    }

    const page =
      activeVisiblePage();

    if (!page) {
      return null;
    }

    if (
      page.matches(
        '#indexPage,' +
        '#itemDetailPage,' +
        '.itemDetailPage,' +
        '.searchPage,' +
        '.videoOsdPage'
      )
    ) {
      return null;
    }

    const hash =
      location.hash
        .toLowerCase();

    const routeLooksLikeLibrary =
      hash.startsWith('#/movies') ||
      hash.startsWith('#/tv') ||
      hash.includes('collectiontype=movies') ||
      hash.includes('collectiontype=tvshows');

    if (
      routeLooksLikeLibrary &&
      page.classList.contains(
        'libraryPage'
      )
    ) {
      return page;
    }

    if (
      page.classList.contains(
        'collectionEditorPage'
      ) &&
      page.classList.contains(
        'libraryPage'
      )
    ) {
      return page;
    }

    return null;
  }

  function nativeLibraryContent(
    root
  ) {
    if (!root) {
      return null;
    }

    return [
      ...root.querySelectorAll(
        '.pageTabContent'
      )
    ].find(
      visible
    ) || root;
  }

  function nativeActiveTabIndex() {
    const active = [
      ...document.querySelectorAll(
        '.emby-tab-button.emby-tab-button-active,' +
        '.emby-tab-button[aria-selected="true"]'
      )
    ].find(
      el => {
        if (!visible(el)) {
          return false;
        }

        const rect =
          el.getBoundingClientRect();

        return (
          rect.top >= -5 &&
          rect.top < 135
        );
      }
    );

    const value =
      Number(
        active?.dataset?.index
      );

    return Number.isFinite(value)
      ? value
      : 0;
  }

  function nativeLibraryCards(
    root
  ) {
    const content =
      nativeLibraryContent(
        root
      );

    if (!content) {
      return [];
    }

    return uniqueVisible([
      ...content.querySelectorAll(
        '.itemsContainer > .card,' +
        '.verticalSection > .card,' +
        '.listItem[data-type]'
      )
    ]).filter(
      el =>
        !el.closest(
          '#castCollapsible,' +
          '#guestCastCollapsible'
        )
    );
  }

  function nativeSectionTitle(
    section,
    container
  ) {
    if (!section) {
      return null;
    }

    const direct =
      section.querySelector(
        '.sectionTitleTextButton,' +
        '.sectionTitle a[href],' +
        '.sectionTitle button,' +
        'a.sectionTitleTextButton[href]'
      );

    if (
      direct &&
      visible(direct)
    ) {
      return direct;
    }

    const containerTop =
      container
        ?.getBoundingClientRect()
        .top ?? Infinity;

    return [
      ...section.querySelectorAll(
        'a[href],button:not([disabled])'
      )
    ].find(
      el => {
        if (
          !visible(el) ||
          el.closest('.card')
        ) {
          return false;
        }

        return (
          el.getBoundingClientRect()
            .bottom <=
          containerTop + 30
        );
      }
    ) || null;
  }

  function buildNativeLibraryRows(
    root
  ) {
    const cards =
      nativeLibraryCards(
        root
      );

    if (!cards.length) {
      return [];
    }

    const bySection =
      new Map();

    for (const card of cards) {
      const container =
        card.closest(
          '.itemsContainer'
        ) ||
        card.parentElement;

      const section =
        card.closest(
          '.verticalSection'
        ) ||
        container;

      const key =
        section ||
        container ||
        root;

      if (!bySection.has(key)) {
        bySection.set(
          key,
          {
            section,
            container,
            cards: []
          }
        );
      }

      bySection.get(key)
        .cards.push(card);
    }

    const result = [];

    for (
      const group of
      bySection.values()
    ) {
      const sorted =
        sortVisual(
          group.cards
        );

      const visualRows = [];

      for (const card of sorted) {
        const rect =
          card.getBoundingClientRect();

        const centerY =
          rect.top +
          rect.height / 2;

        let row =
          visualRows.find(
            candidate =>
              Math.abs(
                candidate.centerY -
                centerY
              ) <
              Math.max(
                55,
                rect.height * 0.28
              )
          );

        if (!row) {
          row = {
            centerY,
            cards: []
          };

          visualRows.push(row);
        }

        row.cards.push(card);
        row.centerY =
          row.cards.reduce(
            (sum, item) => {
              const r =
                item.getBoundingClientRect();

              return sum +
                r.top +
                r.height / 2;
            },
            0
          ) /
          row.cards.length;
      }

      visualRows.sort(
        (a, b) =>
          a.centerY -
          b.centerY
      );

      const title =
        nativeSectionTitle(
          group.section,
          group.container
        );

      visualRows.forEach(
        (row, index) => {
          row.cards.sort(
            (a, b) =>
              a.getBoundingClientRect()
                .left -
              b.getBoundingClientRect()
                .left
          );

          result.push({
            container:
              group.container,
            section:
              group.section,
            title:
              index === 0
                ? title
                : null,
            cards:
              row.cards,
            centerY:
              row.centerY
          });
        }
      );
    }

    return result.sort(
      (a, b) =>
        a.centerY -
        b.centerY
    );
  }

  function nativeLibraryControls(
    root
  ) {
    const content =
      nativeLibraryContent(
        root
      );

    if (!content) {
      return [];
    }

    const firstCard =
      nativeLibraryCards(
        root
      )[0];

    const firstCardTop =
      firstCard
        ?.getBoundingClientRect()
        .top ?? Infinity;

    const controls =
      uniqueVisible([
        ...content.querySelectorAll(
          '.btnPreviousPage,' +
          '.btnNextPage,' +
          '.btnPlayAll,' +
          '.btnShuffle,' +
          '.btnSelectView,' +
          '.btnSort,' +
          '.btnFilter,' +
          '.listPaging button,' +
          '.paging button,' +
          'select:not([disabled])'
        )
      ]).filter(
        el =>
          !el.disabled &&
          el.getAttribute(
            'aria-disabled'
          ) !== 'true' &&
          !el.classList.contains(
            'alphaPickerButton'
          ) &&
          !el.closest(
            '.card'
          ) &&
          el.getBoundingClientRect()
            .top <
          firstCardTop
      );

    return sortVisual(
      controls
    );
  }

  function nativeAlphaTargets(
    root
  ) {
    const content =
      nativeLibraryContent(
        root
      );

    if (!content) {
      return [];
    }

    const targets =
      uniqueVisible([
        ...content.querySelectorAll(
          '.alphaPickerButton'
        )
      ]).filter(
        el =>
          !el.disabled &&
          el.getAttribute(
            'aria-disabled'
          ) !== 'true'
      );

    const top =
      new Map(
        targets.map(
          target => [
            target,
            target.getBoundingClientRect()
              .top
          ]
        )
      );

    return targets.sort(
      (a, b) =>
        top.get(a) -
        top.get(b)
    );
  }

  function clearNativeLibraryState() {
    nativeLibraryRoot = null;
    nativeLibraryDirty = true;
    nativeLibraryRows = [];
    nativeLibraryRow = 0;
    nativeLibraryCol = 0;
    nativeLibraryControlsCache = [];
    nativeLibraryControlIndex = 0;
    nativeAlphaTargetsCache = [];
    nativeAlphaIndex = 0;
    nativeAlphaReturnRow = 0;
    nativeAlphaReturnCol = 0;
    nativeSectionTitleTarget = null;
    nativeSectionReturnRow = 0;
  }

  function refreshNativeLibraryState(
    root
  ) {
    nativeLibraryRoot = root;
    nativeLibraryRows =
      buildNativeLibraryRows(
        root
      );
    nativeLibraryControlsCache =
      nativeLibraryControls(
        root
      );
    nativeAlphaTargetsCache =
      nativeAlphaTargets(
        root
      );

    if (nativeLibraryRows.length) {
      nativeLibraryRow =
        Math.max(
          0,
          Math.min(
            nativeLibraryRow,
            nativeLibraryRows.length - 1
          )
        );

      const cards =
        nativeLibraryRows[
          nativeLibraryRow
        ].cards;

      nativeLibraryCol =
        Math.max(
          0,
          Math.min(
            nativeLibraryCol,
            cards.length - 1
          )
        );
    } else {
      nativeLibraryRow = 0;
      nativeLibraryCol = 0;
    }

    nativeLibraryControlIndex =
      Math.max(
        0,
        Math.min(
          nativeLibraryControlIndex,
          Math.max(
            0,
            nativeLibraryControlsCache.length - 1
          )
        )
      );

    nativeAlphaIndex =
      Math.max(
        0,
        Math.min(
          nativeAlphaIndex,
          Math.max(
            0,
            nativeAlphaTargetsCache.length - 1
          )
        )
      );

    nativeLibraryDirty =
      false;
  }

  function scrollNativeTarget(
    target
  ) {
    if (!target) {
      return;
    }

    const rect =
      target.getBoundingClientRect();

    if (
      rect.top >=
        115 &&
      rect.bottom <=
        innerHeight -
          70
    ) {
      return;
    }

    /*
     * Native library grid movement is vertical. Adjust only the vertical
     * scroll owner so a column move can never shift the page horizontally.
     */
    const scroller =
      nearestScrollableAncestor(
        target,
        nativeLibraryRoot
      ) ||
      document.scrollingElement ||
      document.documentElement;

    const viewport =
      (
        scroller ===
          document.scrollingElement ||
        scroller ===
          document.documentElement ||
        scroller ===
          document.body
      )
        ? {
            top:
              0,
            bottom:
              innerHeight,
            height:
              innerHeight
          }
        :
          scroller
            .getBoundingClientRect();

    const targetCenter =
      rect.top +
      rect.height /
        2;

    const viewportCenter =
      viewport.top +
      viewport.height /
        2;

    scroller.scrollTop +=
      targetCenter -
      viewportCenter;
  }

  function showNativeCardFocus() {
    const card =
      nativeLibraryRows[
        nativeLibraryRow
      ]?.cards[
        nativeLibraryCol
      ];

    if (!card) {
      hideFocus();
      return;
    }

    scrollNativeTarget(card);

    requestAnimationFrame(
      () =>
        requestAnimationFrame(
          () =>
            showFocus(card)
        )
    );
  }

  function setNativeGridPosition(
    row,
    col
  ) {
    if (!nativeLibraryRows.length) {
      return false;
    }

    nativeLibraryRow =
      Math.max(
        0,
        Math.min(
          row,
          nativeLibraryRows.length - 1
        )
      );

    const cards =
      nativeLibraryRows[
        nativeLibraryRow
      ].cards;

    if (!cards.length) {
      return false;
    }

    nativeLibraryCol =
      Math.max(
        0,
        Math.min(
          col,
          cards.length - 1
        )
      );

    zone = 'native-grid';
    nativeSectionTitleTarget = null;
    showNativeCardFocus();
    return true;
  }

  function showNativeControlFocus() {
    const target =
      nativeLibraryControlsCache[
        nativeLibraryControlIndex
      ];

    if (!target) {
      hideFocus();
      return;
    }

    scrollNativeTarget(target);
    requestAnimationFrame(
      () =>
        showFocusElement(
          target
        )
    );
  }

  function enterNativeControls() {
    if (!nativeLibraryControlsCache.length) {
      return false;
    }

    nativeLibraryControlIndex =
      Math.max(
        0,
        Math.min(
          nativeLibraryControlIndex,
          nativeLibraryControlsCache.length - 1
        )
      );

    zone = 'native-controls';
    showNativeControlFocus();
    return true;
  }

  function showNativeAlphaFocus() {
    const target =
      nativeAlphaTargetsCache[
        nativeAlphaIndex
      ];

    if (!target) {
      hideFocus();
      return;
    }

    showFocusElement(target);
  }

  function enterNativeAlpha() {
    if (!nativeAlphaTargetsCache.length) {
      return false;
    }

    nativeAlphaReturnRow =
      nativeLibraryRow;
    nativeAlphaReturnCol =
      nativeLibraryCol;

    const card =
      nativeLibraryRows[
        nativeLibraryRow
      ]?.cards[
        nativeLibraryCol
      ];

    if (card) {
      const cardY =
        card.getBoundingClientRect()
          .top +
        card.getBoundingClientRect()
          .height / 2;

      let best = 0;
      let bestDistance = Infinity;

      nativeAlphaTargetsCache.forEach(
        (target, index) => {
          const rect =
            target.getBoundingClientRect();

          const distance =
            Math.abs(
              rect.top +
              rect.height / 2 -
              cardY
            );

          if (distance < bestDistance) {
            bestDistance = distance;
            best = index;
          }
        }
      );

      nativeAlphaIndex = best;
    }

    zone = 'native-alpha';
    showNativeAlphaFocus();
    return true;
  }

  function closestNativeRowToViewport() {
    if (!nativeLibraryRows.length) {
      return 0;
    }

    const targetY =
      innerHeight * 0.52;

    let best =
      nativeAlphaReturnRow;
    let bestDistance =
      Infinity;

    nativeLibraryRows.forEach(
      (row, index) => {
        const card =
          row.cards[0];

        if (!card) {
          return;
        }

        const rect =
          card.getBoundingClientRect();

        const distance =
          Math.abs(
            rect.top +
            rect.height / 2 -
            targetY
          );

        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      }
    );

    return best;
  }

  function enterNativeSectionTitle(
    rowIndexValue
  ) {
    const row =
      nativeLibraryRows[
        rowIndexValue
      ];

    if (!row?.title) {
      return false;
    }

    nativeSectionReturnRow =
      rowIndexValue;
    nativeSectionTitleTarget =
      row.title;
    zone =
      'native-section-title';

    scrollNativeTarget(
      nativeSectionTitleTarget
    );

    requestAnimationFrame(
      () =>
        showFocusElement(
          nativeSectionTitleTarget
        )
    );

    return true;
  }

  function activateNativeCard() {
    const card =
      nativeLibraryRows[
        nativeLibraryRow
      ]?.cards[
        nativeLibraryCol
      ];

    if (!card) {
      return false;
    }

    return click(
      card.querySelector(
        '.cardImageContainer.itemAction,' +
        '.cardContent.itemAction,' +
        'a.itemAction[href],' +
        'a[href],' +
        'button.itemAction'
      ) ||
      card
    );
  }

  function enterNativeLibrary(
    root,
    fromHeader = false
  ) {
    clearNativeLibraryState();
    refreshNativeLibraryState(root);

    if (
      fromHeader &&
      nativeLibraryControlsCache.length
    ) {
      nativeLibraryControlIndex = 0;
      return enterNativeControls();
    }

    if (nativeLibraryRows.length) {
      nativeLibraryRow = 0;
      nativeLibraryCol = 0;
      return setNativeGridPosition(
        0,
        0
      );
    }

    if (nativeLibraryControlsCache.length) {
      nativeLibraryControlIndex = 0;
      return enterNativeControls();
    }

    return enterHeader(true);
  }

  function handleNativeLibrary(
    event,
    root
  ) {
    if (
      isBackKey(
        event.key
      )
    ) {
      consume(
        event
      );

      parentMainTabKey =
        'home';

      if (homeOrigin) {
        homeReturnPending = true;
        history.back();
      } else goUniversalHome();

      return true;
    }

    if (zone === 'header') {
      return handleHeader(event);
    }

    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        ' ',
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    consume(event);

    if (
      nativeLibraryDirty ||
      nativeLibraryRoot !==
        root ||
      !nativeLibraryRoot
        ?.isConnected
    ) {
      refreshNativeLibraryState(
        root
      );
    }

    if (zone === 'native-controls') {
      if (!nativeLibraryControlsCache.length) {
        return enterNativeLibrary(
          root,
          false
        );
      }

      if (event.key === 'ArrowLeft') {
        nativeLibraryControlIndex =
          Math.max(
            0,
            nativeLibraryControlIndex - 1
          );
      } else if (
        event.key === 'ArrowRight'
      ) {
        nativeLibraryControlIndex =
          Math.min(
            nativeLibraryControlsCache.length - 1,
            nativeLibraryControlIndex + 1
          );
      } else if (
        event.key === 'ArrowUp'
      ) {
        enterHeader(true);
        return true;
      } else if (
        event.key === 'ArrowDown'
      ) {
        if (nativeLibraryRows.length) {
          setNativeGridPosition(
            0,
            Math.min(
              nativeLibraryCol,
              nativeLibraryRows[0]
                .cards.length - 1
            )
          );
        }
        return true;
      } else if (
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        const target =
          nativeLibraryControlsCache[
            nativeLibraryControlIndex
          ];

        click(target);

        setTimeout(
          () => {
            const liveRoot =
              nativeLibraryPageRoot();

            if (liveRoot) {
              refreshNativeLibraryState(
                liveRoot
              );

              if (
                zone ===
                'native-controls'
              ) {
                showNativeControlFocus();
              }
            }
          },
          180
        );

        return true;
      }

      showNativeControlFocus();
      return true;
    }

    if (zone === 'native-alpha') {
      if (!nativeAlphaTargetsCache.length) {
        return setNativeGridPosition(
          nativeAlphaReturnRow,
          nativeAlphaReturnCol
        );
      }

      if (event.key === 'ArrowUp') {
        nativeAlphaIndex =
          Math.max(
            0,
            nativeAlphaIndex - 1
          );
      } else if (
        event.key === 'ArrowDown'
      ) {
        nativeAlphaIndex =
          Math.min(
            nativeAlphaTargetsCache.length - 1,
            nativeAlphaIndex + 1
          );
      } else if (
        event.key === 'ArrowLeft'
      ) {
        refreshNativeLibraryState(root);

        const row =
          closestNativeRowToViewport();

        setNativeGridPosition(
          row,
          Math.min(
            nativeAlphaReturnCol,
            nativeLibraryRows[row]
              ?.cards.length - 1
          )
        );

        return true;
      } else if (
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        click(
          nativeAlphaTargetsCache[
            nativeAlphaIndex
          ]
        );

        setTimeout(
          () => {
            const liveRoot =
              nativeLibraryPageRoot();

            if (liveRoot) {
              refreshNativeLibraryState(
                liveRoot
              );
              showNativeAlphaFocus();
            }
          },
          180
        );

        return true;
      }

      showNativeAlphaFocus();
      return true;
    }

    if (
      zone ===
      'native-section-title'
    ) {
      if (
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        click(
          nativeSectionTitleTarget
        );
        return true;
      }

      if (event.key === 'ArrowDown') {
        setNativeGridPosition(
          nativeSectionReturnRow,
          0
        );
        return true;
      }

      if (event.key === 'ArrowUp') {
        if (nativeSectionReturnRow > 0) {
          const previousRow =
            nativeSectionReturnRow - 1;

          setNativeGridPosition(
            previousRow,
            Math.min(
              nativeLibraryCol,
              nativeLibraryRows[
                previousRow
              ].cards.length - 1
            )
          );
        } else if (
          nativeLibraryControlsCache.length
        ) {
          enterNativeControls();
        } else {
          enterHeader(true);
        }

        return true;
      }

      return true;
    }

    if (zone !== 'native-grid') {
      return enterNativeLibrary(
        root,
        false
      );
    }

    if (!nativeLibraryRows.length) {
      return true;
    }

    const currentRow =
      nativeLibraryRows[
        nativeLibraryRow
      ];

    if (!currentRow?.cards.length) {
      return true;
    }

    if (event.key === 'ArrowLeft') {
      if (nativeLibraryCol > 0) {
        nativeLibraryCol -= 1;
        showNativeCardFocus();
      } else {
        const drawerButton =
          document.querySelector(
            '.mainDrawerButton'
          );

        if (drawerButton) {
          click(drawerButton);
          setTimeout(
            () =>
              enterDrawer(true),
            120
          );
        }
      }

      return true;
    }

    if (event.key === 'ArrowRight') {
      if (
        nativeLibraryCol <
        currentRow.cards.length - 1
      ) {
        nativeLibraryCol += 1;
        showNativeCardFocus();
      } else if (
        nativeActiveTabIndex() === 0 &&
        nativeAlphaTargetsCache.length
      ) {
        enterNativeAlpha();
      }

      return true;
    }

    if (event.key === 'ArrowDown') {
      if (
        nativeLibraryRow <
        nativeLibraryRows.length - 1
      ) {
        setNativeGridPosition(
          nativeLibraryRow + 1,
          nativeLibraryCol
        );
      }

      return true;
    }

    if (event.key === 'ArrowUp') {
      const title =
        currentRow.title;

      if (title) {
        enterNativeSectionTitle(
          nativeLibraryRow
        );
      } else if (nativeLibraryRow > 0) {
        setNativeGridPosition(
          nativeLibraryRow - 1,
          nativeLibraryCol
        );
      } else if (
        nativeLibraryControlsCache.length
      ) {
        enterNativeControls();
      } else {
        enterHeader(true);
      }

      return true;
    }

    if (
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      activateNativeCard();
      return true;
    }

    return true;
  }

  // ============================================================
  // NATIVE DIALOGS
  // ============================================================

  function playerActionSheet() {
    if (!playerPage()) {
      return null;
    }

    return [
      ...document.querySelectorAll(
        '.dialogContainer .actionSheet,' +
        '.actionSheet'
      )
    ].find(
      root =>
        visible(root) &&
        !root.closest(
          '.bst-popout-wrapper'
        ) &&
        !root.closest(
          '.je-more-info-modal'
        )
    ) || null;
  }

  function playerActionSheetTargets(
    root
  ) {
    if (!root) {
      return [];
    }

    return uniqueVisible([
      ...root.querySelectorAll(
        '.actionSheetMenuItem:not([disabled])'
      )
    ]);
  }

  function preferredPlayerActionSheetTarget(
    root,
    targets
  ) {
    const active =
      document.activeElement;

    const focused =
      targets.find(
        el =>
          el === active ||
          el.classList.contains(
            'autoFocus'
          )
      );

    if (focused) {
      return focused;
    }

    return (
      targets.find(
        el => {
          const check =
            el.querySelector(
              '.material-icons.check'
            );

          return (
            check &&
            visible(check)
          );
        }
      ) ||
      targets[0] ||
      null
    );
  }

  function enterPlayerActionSheet(
    root
  ) {
    const targets =
      playerActionSheetTargets(
        root
      );

    zone =
      'player-action-sheet';

    return setExt(
      'player-action-sheet',
      root,
      targets,
      preferredPlayerActionSheetTarget(
        root,
        targets
      )
    );
  }

  function closePlayerActionSheet(
    root
  ) {
    const close =
      [
        ...root.querySelectorAll(
          '.btnCloseActionSheet'
        )
      ].find(
        visible
      );

    if (close) {
      click(close);

      return true;
    }

    return false;
  }

  function handlePlayerActionSheet(
    event,
    root
  ) {
    if (
      [
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      consume(event);

      if (
        !closePlayerActionSheet(
          root
        )
      ) {
        /*
         * Jellyfin ActionSheets enable dialog history by default. Going back
         * one history state closes the top sheet through DialogHashHandler
         * without sending another keyboard event through our capture handler.
         */
        window.history.back();
      }

      setTimeout(
        resolveContext,
        80
      );

      return true;
    }

    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        ' '
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    consume(event);

    const targets =
      playerActionSheetTargets(
        root
      );

    const previous =
      extContext ===
        'player-action-sheet'
        ? extTargets[
            extIndex
          ]
        : null;

    extContext =
      'player-action-sheet';

    extRoot =
      root;

    extTargets =
      targets;

    if (!extTargets.length) {
      hideFocus();

      return true;
    }

    let index =
      previous
        ? extTargets.indexOf(
            previous
          )
        : -1;

    if (index < 0) {
      const preferred =
        preferredPlayerActionSheetTarget(
          root,
          extTargets
        );

      index =
        preferred
          ? extTargets.indexOf(
              preferred
            )
          : 0;
    }

    extIndex =
      Math.max(
        0,
        index
      );

    if (
      event.key ===
        'ArrowUp'
    ) {
      extIndex =
        Math.max(
          0,
          extIndex - 1
        );
    } else if (
      event.key ===
        'ArrowDown'
    ) {
      extIndex =
        Math.min(
          extTargets.length - 1,
          extIndex + 1
        );
    } else if (
      event.key ===
        'Enter' ||
      event.key ===
        ' '
    ) {
      const target =
        extTargets[
          extIndex
        ];

      click(target);

      setTimeout(
        resolveContext,
        80
      );

      return true;
    }

    const target =
      extTargets[
        extIndex
      ];

    scrollModalTarget(
      target,
      root
    );

    showFocusElement(target);

    return true;
  }

  function nativeDialog() {
    return [
      ...document.querySelectorAll(
        '.dialogContainer .dialog,' +
        '.dialogContainer .formDialog,' +
        '.actionSheet,' +
        '.selectionCommandsPanel,' +
        '.promptDialog,[role="dialog"],[role="menu"],[role="listbox"]'
      )
    ].find(
      root =>
        visible(
          root
        ) &&
        !root.closest(
          '.bst-popout-wrapper'
        ) &&
        !root.closest(
          '.je-more-info-modal'
        ) &&
        !looksLikeRequestForm(
          root
        )
    ) || null;
  }

  function nativeDialogTargets(
    root
  ) {
    return uiControlTargets(root);
  }

  // Native Jellyfin, React/MUI and plugin forms share these semantics.
  // Keep only actionable leaves; nested icons/text must not become stops.
  function uiControlTargets(root) {
    if (!root) return [];
    const controls = [...root.querySelectorAll(
      'button,a[href],input:not([type="hidden"]),select,textarea,summary,' +
      '[role="button"],[role="tab"],[role="menuitem"],[role="menuitemcheckbox"],' +
      '[role="menuitemradio"],[role="option"],[role="checkbox"],[role="switch"],' +
      '[role="combobox"],[role="slider"],label,' +
      // Jellyfin Enhanced cards that open an item (Requests, Downloads, Issues, Calendar)
      '.je-download-card[data-media-id],.je-request-card[data-media-id],.je-issue-card[data-media-id],' +
      '.je-calendar-event[data-event-id],.je-calendar-agenda-event[data-event-id],.je-calendar-card[data-event-id],' +
      // Calendar filter chips (Movies, Series, Requests, Watchlist, Unmonitored, ...)
      '.je-calendar-legend-item'
    )];
    return sortVisual(uniqueVisible(controls.filter(el => {
      if (el.disabled || el.matches(':disabled') || el.closest('[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"]')) return false;
      if (el.matches('label')) {
        const input = el.control || el.querySelector('input');
        return input && !input.disabled && !visible(input);
      }
      return !controls.some(parent => parent !== el && parent.contains(el) &&
        parent.matches('button,a[href],[role="button"],[role="menuitem"],[role="option"]'));
    })));
  }

  function activateUiControl(target) {
    const control = target?.control || underlyingControl(target);
    if (control?.tagName === 'SELECT') {
      return enterSelectMode(control, target);
    }
    if (control?.matches?.('input[type="date"],input[type="time"],input[type="datetime-local"],input[type="month"],input[type="week"],input[type="number"]')) {
      control.focus();
      nativeEditingControl = control;
      return true;
    }
    if (control?.matches?.('textarea,input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="range"])')) {
      openKeyboard(control);
      return true;
    }
    return click(target);
  }

  /*
   * Pages delivered by the Plugin Pages plugin (Jellyfin Enhanced's Requests
   * and Calendar, and other plugins' pages) live at
   * #/userpluginsettings.html?pageUrl=... inside #userPluginPreferencesPage.
   */
  function pluginPageRoot() {
    if (!/userpluginsettings/i.test(location.hash)) return null;
    return [...document.querySelectorAll('#userPluginPreferencesPage,.userPreferencesPage')].find(visible) || null;
  }

  function settingsPageRoot() {
    if (/^#!?\/home(?:[?/?]|$)/i.test(location.hash)) return null;
    const pluginPage = pluginPageRoot();
    if (pluginPage) return pluginPage;
    if (document.body.classList.contains('dashboardDocument')) return document.body;
    const page = activeVisiblePage();
    if (/\/(?:dashboard|mypreferences|myprofile|userprofile|display|home|playback|subtitles|quickconnect|configuration|plugins|users|devices|scheduledtasks|networking|branding|api|metadata)/i.test(location.hash) && !/^#!?\/home(?:[?/?]|$)/i.test(location.hash)) {
      return page || document.querySelector('main,[role="main"]');
    }
    // Legacy settings/plugin pages expose forms even when their route is custom.
    if (page && !page.matches('#indexPage,.homePage') && page.querySelector('form')) return page;
    return document.querySelector('main,[role="main"]');
  }

  /*
   * Row-and-column movement for plugin pages (Jellyfin Enhanced Requests and
   * Calendar). Left/Right walk the current row in order and stop at its ends.
   * Up/Down stay in the same column when something is directly above/below,
   * otherwise go to the nearest row and pick the closest item horizontally.
   * The fixed header always counts as the top row.
   */
  function gridBox(el) {
    const r = el.getBoundingClientRect();
    const inHeader = !!el.closest?.('.skinHeader');
    const y = inHeader ? r.top - 1e6 : r.top + scrollY;
    return { el, left: r.left, right: r.right, top: y, bottom: y + r.height, cx: r.left + r.width / 2, cy: y + r.height / 2, h: r.height, w: r.width };
  }

  function gridNext(direction, targets, index) {
    const boxes = targets.map(gridBox);
    const cur = boxes[index];
    if (!cur) return -1;
    const others = boxes.filter((b, i) => i !== index && b.w > 0 && b.h > 0 && !(b.el.contains(cur.el) || cur.el.contains(b.el)));
    const vOverlap = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    const hOverlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const nearestByHeight = list => list.sort((a, b) => Math.abs(a.cy - cur.cy) - Math.abs(b.cy - cur.cy))[0];
    let pick = null;

    if (direction === 'left' || direction === 'right') {
      const sign = direction === 'right' ? 1 : -1;
      const ahead = others.filter(b => sign * (b.cx - cur.cx) > 4);

      // Calendar week/month: step to the next day in the same week that has
      // events, onto the event closest in height.
      const day = cur.el.closest?.('.je-calendar-day');
      if (day) {
        const dayBox = gridBox(day);
        const days = [...(day.parentElement?.children || [])]
          .filter(d => d !== day && d.classList?.contains('je-calendar-day'))
          .map(d => gridBox(d))
          .filter(d => sign * (d.cx - dayBox.cx) > 4 && vOverlap(d, dayBox) > dayBox.h * 0.5)
          .sort((a, b) => sign * (a.cx - b.cx));
        for (const d of days) {
          const inDay = ahead.filter(b => d.el.contains(b.el));
          if (inDay.length) {
            pick = nearestByHeight(inDay);
            break;
          }
        }
      }

      if (!pick) {
        // Same row: overlaps at least half of the shorter of the two vertically.
        const row = ahead.filter(b => vOverlap(b, cur) >= Math.min(b.h, cur.h) * 0.5);
        if (row.length) {
          pick = row.sort((a, b) => sign * (a.cx - b.cx))[0];
        } else if (day) {
          // From the calendar grid's last day out to the sidebar: the nearest
          // item that way, never up into an earlier row. Elsewhere the end of
          // a row stays put.
          const near = ahead.filter(b => b.bottom > cur.top + 4 && Math.abs(b.cy - cur.cy) < innerHeight);
          pick = near.sort((a, b) =>
            (Math.abs(a.cx - cur.cx) + 3 * Math.abs(a.cy - cur.cy)) -
            (Math.abs(b.cx - cur.cx) + 3 * Math.abs(b.cy - cur.cy)))[0] || null;
        }
      }
    } else {
      const sign = direction === 'down' ? 1 : -1;
      // Only things fully above/below count (a sidebar beside the grid isn't "above").
      let ahead = others.filter(b => sign > 0 ? b.top >= cur.bottom - 4 : b.bottom <= cur.top + 4);
      // From a calendar day, never hop sideways into another day's events.
      const day = cur.el.closest?.('.je-calendar-day');
      if (day) {
        const grid = day.parentElement;
        const gridBoxes = grid ? gridBox(grid) : null;
        ahead = ahead.filter(b => hOverlap(b, cur) > 0 ||
          (gridBoxes && (sign > 0 ? b.top >= gridBoxes.bottom - 4 : b.bottom <= gridBoxes.top + 4)));
      }
      // Same column first: the nearest item directly above/below.
      const column = ahead.filter(b => hOverlap(b, cur) > 0);
      const edge = b => sign > 0 ? b.top : -b.bottom;
      const curEdge = sign > 0 ? cur.bottom : -cur.top;
      const nextRow = () => {
        const first = Math.min(...ahead.map(edge));
        const rowItems = ahead.filter(b => edge(b) <= first + Math.max(16, Math.min(...ahead.map(x => x.h)) * 0.6));
        return rowItems.sort((a, b) => Math.abs(a.cx - cur.cx) - Math.abs(b.cx - cur.cx))[0];
      };
      if (column.length) {
        pick = column.sort((a, b) =>
          sign * (a.cy - b.cy) || Math.abs(a.cx - cur.cx) - Math.abs(b.cx - cur.cx))[0];
        // Don't jump over a whole row that is much closer (e.g. from the page
        // header down to the toolbar, not past it into the grid).
        const rowGap = Math.min(...ahead.map(edge)) - curEdge;
        const columnGap = edge(pick) - curEdge;
        if (columnGap > rowGap + Math.max(60, cur.h)) pick = nextRow();
      } else if (ahead.length) {
        // Otherwise the next row, closest horizontally.
        pick = nextRow();
      }
    }
    return pick ? targets.indexOf(pick.el) : -1;
  }

  function moveGrid(direction) {
    const next = gridNext(direction, extTargets, extIndex);
    if (next < 0) return true; // at an edge: stay put
    extIndex = next;
    const target = extTargets[extIndex];
    scrollModalTarget(target, extRoot);
    showFocusElement(target);
    return true;
  }

  function handleSettings(event, root) {
    if (isBackKey(event.key)) {
      consume(event);
      history.back();
      return true;
    }
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(event.key)) return false;
    consume(event);
    setExt('settings', root, settingsControlTargets(root));
    if (event.key === 'Enter' || event.key === ' ') return activateUiControl(extTargets[extIndex]);
    const control = underlyingControl(extTargets[extIndex]);
    if (control?.matches?.('input[type="range"]') && ['ArrowLeft','ArrowRight'].includes(event.key)) {
      if (event.key === 'ArrowLeft') control.stepDown(); else control.stepUp();
      dispatchValueEvents(control);
      return true;
    }
    if (root?.matches?.('#userPluginPreferencesPage,.userPreferencesPage') && /userpluginsettings/i.test(location.hash)) {
      return moveGrid(event.key.slice(5).toLowerCase());
    }
    return moveExt(event.key.slice(5).toLowerCase());
  }

  function settingsControlTargets(root) {
    rebuildHeaderTargets();
    return sortVisual(uniqueVisible([...headerTargets, ...uiControlTargets(root)]));
  }

  function enterNativeDialog(
    root
  ) {
    const targets =
      nativeDialogTargets(
        root
      );

    zone =
      'native-dialog';

    const preferred =
      targets.find(
        el =>
          el === document.activeElement ||
          el.getAttribute(
            'aria-selected'
          ) === 'true' ||
          el.getAttribute(
            'aria-checked'
          ) === 'true' ||
          el.matches(
            '[autofocus],.selected,.emby-button-showfocus'
          )
      ) ||
      targets[0];

    return setExt(
      'native-dialog',
      root,
      targets,
      preferred
    );
  }

  function handleNativeDialog(
    event,
    root
  ) {
    if (
      [
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      if (
        closeModal(
          root
        )
      ) {
        consume(
          event
        );

        setTimeout(
          resolveContext,
          80
        );

        return true;
      }

      /*
       * If Jellyfin owns the dialog's Back behavior, leave the original
       * event untouched so its native handler can close it.
       */
      return false;
    }

    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        ' '
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    consume(
      event
    );

    enterNativeDialog(root);

    if (
      event.key ===
      'Enter' ||
      event.key ===
      ' '
    ) {
      activateUiControl(extTargets[extIndex]);

      setTimeout(
        resolveContext,
        80
      );

      return true;
    }

    const control = underlyingControl(extTargets[extIndex]);
    if (control?.matches?.('input[type="range"]') && ['ArrowLeft','ArrowRight'].includes(event.key)) {
      if (event.key === 'ArrowLeft') control.stepDown(); else control.stepUp();
      dispatchValueEvents(control);
      return true;
    }
    moveExt(
      event.key
        .replace(
          'Arrow',
          ''
        )
        .toLowerCase()
    );

    return true;
  }

  // ============================================================
  // SCOPED OBSERVERS
  // ============================================================

  function disconnectPlayerObserver() {
    playerObserver
      ?.disconnect();

    playerObserver =
      null;

    playerObserverRoot =
      null;

    playerUpNextObserver
      ?.disconnect();

    playerUpNextObserver =
      null;

    playerUpNextObserverRoot =
      null;
  }

  function ensurePlayerObserver(
    page = playerPage()
  ) {
    if (!page) {
      disconnectPlayerObserver();

      return;
    }

    const bottom =
      playerBottomElement(
        page
      );

    if (!bottom) {
      return;
    }

    const upNextRoot =
      page.querySelector(
        '.upNextContainer'
      ) ||
      document.querySelector(
        '.upNextContainer'
      );

    const sameBottom =
      playerObserver &&
      playerObserverRoot ===
        bottom &&
      bottom.isConnected;

    const sameUpNext =
      playerUpNextObserverRoot ===
        upNextRoot &&
      (
        !upNextRoot ||
        upNextRoot.isConnected
      );

    if (
      sameBottom &&
      sameUpNext
    ) {
      return;
    }

    disconnectPlayerObserver();

    playerObserverRoot =
      bottom;

    playerUpNextObserverRoot =
      upNextRoot;

    playerObserver =
      new MutationObserver(
        () => {
          if (
            zone ===
              'player' &&
            playerSleeping(
              page
            ) &&
            !playerActionControls(
              page
            ).length
          ) {
            hideFocus();
          }
        }
      );

    playerObserver.observe(
      bottom,
      {
        attributes:
          true,

        attributeFilter: [
          'class'
        ]
      }
    );

    if (
      upNextRoot
    ) {
      const syncUpNextFocus =
        () => {
          const actions =
            playerUpNextControls();

          if (
            actions.length
          ) {
            zone =
              'player';

            playerLane =
              'action';

            if (
              !actions.includes(
                focusTarget
              )
            ) {
              playerActionIndex =
                0;
            } else {
              playerActionIndex =
                Math.max(
                  0,
                  actions.indexOf(
                    focusTarget
                  )
                );
            }

            showPlayerFocus();

            return;
          }

          if (
            playerLane ===
              'action' &&
            !playerSegmentSkipButton()
          ) {
            playerLane =
              'bottom';

            if (
              playerSleeping(
                page
              )
            ) {
              hideFocus();
            } else {
              showPlayerFocus();
            }
          }
        };

      playerUpNextObserver =
        new MutationObserver(
          syncUpNextFocus
        );

      playerUpNextObserver.observe(
        upNextRoot,
        {
          attributes:
            true,

          attributeFilter: [
            'class'
          ]
        }
      );

      syncUpNextFocus();
    }
  }

  function disconnectMediaObserver() {
    mediaObserver
      ?.disconnect();

    mediaObserver =
      null;

    mediaObserverRoot =
      null;
  }

  function findMediaObserverRoot() {
    return (
      document.querySelector(
        '#slides-container'
      ) ||
      getActiveMediaSlide()
        ?.parentElement ||
      null
    );
  }

  function ensureMediaObserver() {
    const root =
      findMediaObserverRoot();

    if (!root) {
      disconnectMediaObserver();

      return;
    }

    if (
      mediaObserver &&
      mediaObserverRoot ===
      root &&
      root.isConnected
    ) {
      return;
    }

    disconnectMediaObserver();

    mediaObserverRoot =
      root;

    mediaObserver =
      new MutationObserver(
        () => {
          if (
            zone !==
            'media'
          ) {
            return;
          }

          clearTimeout(
            mediaBarTimer
          );

          mediaBarTimer =
            setTimeout(
              () => {
                if (
                  zone ===
                  'media'
                ) {
                  showMediaControlFocus();
                }
              },
              100
            );
        }
      );

    mediaObserver.observe(
      root,
      {
        childList:
          true,

        subtree:
          true,

        attributes:
          true,

        attributeFilter: [
          'class'
        ]
      }
    );
  }

  function maintainScopedObservers() {
    clearTimeout(
      observerMaintenanceTimer
    );

    observerMaintenanceTimer =
      setTimeout(
        () => {
          ensureMediaObserver();
          ensureHomeRowsObserver();
          const pauseOverlay = document.querySelector('#pause-screen-overlay');
          if (pauseOverlay !== pauseScreenObserverRoot) {
            pauseScreenObserver?.disconnect();
            pauseScreenObserverRoot = pauseOverlay;
            pauseScreenObserver = pauseOverlay ? new MutationObserver(() => {
              if (enhancedPauseScreen()) hideFocus();
              scheduleContextRefresh();
            }) : null;
            pauseScreenObserver?.observe(pauseOverlay, {
              attributes: true, attributeFilter: ['aria-hidden', 'class', 'style']
            });
          }
          const details = detailRoot();
          if (details !== detailObserverRoot) {
            detailObserver?.disconnect();
            detailObserverRoot = details;
            detailObserver = details ? new MutationObserver(() => scheduleContextRefresh()) : null;
            detailObserver?.observe(details, {
              subtree: true, attributes: true,
              attributeFilter: ['class', 'disabled', 'aria-hidden']
            });
          }

          if (
            zone ===
            'player' ||
            playerPage()
          ) {
            ensurePlayerObserver();
          } else {
            disconnectPlayerObserver();
          }
        },
        80
      );
  }

  function scheduleContextRefresh(
    delay = 45
  ) {
    clearTimeout(
      contextRefreshTimer
    );

    contextRefreshTimer =
      setTimeout(
        () => {
          /*
           * DOM changes can introduce a higher-priority context without a
           * route change (dialogs, SeerrFin popouts, drawers, same-route
           * pages). Always re-resolve instead of waiting for D-pad input.
           */
          resolveContext();
          if ((!focusTarget || !focusTarget.isConnected) && !pendingHomeDown && !homeReturnPending) {
            if (zone === 'header') {
              rebuildHeaderTargets();

              const remembered =
                findRememberedHeaderTarget();

              if (remembered) {
                headerIndex =
                  headerTargets.indexOf(
                    remembered
                  );

                showFocusElement(
                  remembered
                );
              } else {
                showFocusElement(
                  headerTargets[
                    headerIndex
                  ]
                );
              }
            } else if (zone === 'library') {
              rebuildRows();
              if (rows.length) selectRow(rowIndex, cardIndex);
              else enterHeader(true);
            } else if (zone === 'seerr-library') enterSeerrDiscovery();
          }
        },
        delay
      );
  }

  function mutationIntroducesOverlay(
    mutations
  ) {
    const selector =
      '.dialogContainer,' +
      '.dialog,' +
      '.formDialog,' +
      '.actionSheet,' +
      '.selectionCommandsPanel,' +
      '.promptDialog,' +
      '.bst-popout-wrapper,' +
      '.je-more-info-modal,' +
      '.bst-request-form,' +
      '#jws3-overlay,' +
      '.jws3-dialog';

    for (
      const mutation of
      mutations
    ) {
      if (
        mutation.type !==
        'childList'
      ) {
        continue;
      }

      for (
        const node of
        mutation.addedNodes
      ) {
        if (
          !(node instanceof Element)
        ) {
          continue;
        }

        if (
          node.matches?.(
            selector
          ) ||
          node.querySelector?.(
            selector
          )
        ) {
          return true;
        }
      }
    }

    return false;
  }

  function installGlobalObserver() {
    globalObserver
      ?.disconnect();

    globalObserver =
      new MutationObserver(
        mutations => {
          let changed =
            false;

          for (
            const mutation of
            mutations
          ) {
            if (
              mutation.type !==
                'childList' ||
              !(
                mutation.addedNodes
                  .length ||
                mutation.removedNodes
                  .length
              )
            ) {
              continue;
            }

            changed =
              true;

            const target =
              mutation.target instanceof
                Element
                ? mutation.target
                : mutation.target
                    ?.parentElement;

            if (
              target &&
              (
                target.closest?.(
                  '#jws3-overlay'
                ) ||
                target.closest?.(
                  '.skinHeader,.headerTabs'
                )
              )
            ) {
              watchlistRowsDirty =
                true;
            }

            if (
              target &&
              nativeLibraryRoot &&
              nativeLibraryRoot.contains(
                target
              )
            ) {
              nativeLibraryDirty =
                true;
            }
          }

          if (!changed) {
            return;
          }

          wakeFocusTracking();

          if (
            mutationIntroducesOverlay(
              mutations
            )
          ) {
            /*
             * Never leave the old page's ring visible behind a newly
             * mounted overlay while its controls finish rendering.
             */
            hideFocus();
          }

          maintainScopedObservers();
          scheduleContextRefresh();
        }
      );

    globalObserver.observe(
      document.body,
      {
        childList:
          true,

        subtree:
          true
      }
    );
  }

  // ============================================================
  // ROUTE / SAME-PAGE STATE
  // ============================================================

  function resetOnRoute() {
    if (
      lastLocationKey ===
      location.href
    ) {
      return false;
    }

    homeMediaSettleToken++;
    homeRowSettleToken++;
    if (homeOrigin && location.href === homeOrigin.url && lastLocationKey !== location.href) homeReturnPending = true;
    watchlistRowsDirty =
      true;
    lastLocationKey =
      location.href;

    resetTransientNavigationState(
      'route-reset'
    );

    clearNativeLibraryState();

    headerTargets =
      [];

    headerIndex =
      0;

    playerLane =
      'bottom';

    playerBottomIndex =
      0;

    playerTopIndex =
      0;

    disconnectPlayerObserver();

    maintainScopedObservers();

    return true;
  }

  function homeCardKey(card) {
    return card?.getAttribute?.('data-id') || card?.querySelector?.('a[href]')?.getAttribute('href') || card?.id || '';
  }

  function captureHomeOrigin(card) {
    const row =
      rows[
        rowIndex
      ];

    const vertical =
      getVerticalScrollerForRow(
        row
      );

    const horizontal =
      horizontalScrollerForRow(
        row
      );

    homeOrigin = {
      url:
        location.href,

      card,

      key:
        homeCardKey(
          card
        ),

      rowIndex,
      cardIndex,

      container:
        row?.container ||
        null,

      vertical: {
        node:
          vertical ||
          null,

        id:
          vertical?.id ||
          null,

        top:
          vertical?.scrollTop ||
          0
      },

      horizontal: {
        node:
          horizontal ||
          null,

        id:
          horizontal?.id ||
          null,

        left:
          horizontal?.scrollLeft ||
          0
      }
    };
  }

  function restoreHomeOrigin() {
    clearTimeout(
      homeReturnTimer
    );

    homeReturnTimer =
      null;

    const token =
      ++homeReturnToken;

    const saved =
      homeOrigin;

    homeMediaSettleToken++;
    homeRowSettleToken++;

    const settle =
      attempt => {
        homeReturnTimer =
          null;

        if (
          token !==
            homeReturnToken ||
          !homeReturnPending ||
          !saved ||
          location.href !==
            saved.url
        ) {
          return;
        }

        if (
          !detailRoot() &&
          homeRowsRoot()
        ) {
          rebuildRows();

          let ri =
            rows.findIndex(
              row =>
                row.cards.includes(
                  saved.card
                )
            );

          let ci =
            ri >= 0
              ? rows[
                  ri
                ].cards.indexOf(
                  saved.card
                )
              : -1;

          if (
            ri < 0 &&
            saved.key
          ) {
            const ordered =
              rows
                .map(
                  (
                    row,
                    index
                  ) => ({
                    row,
                    index
                  })
                )
                .sort(
                  (a, b) =>
                    Math.abs(
                      a.index -
                      saved.rowIndex
                    ) -
                    Math.abs(
                      b.index -
                      saved.rowIndex
                    )
                );

            for (
              const {
                row,
                index
              } of ordered
            ) {
              ci =
                row.cards.findIndex(
                  card =>
                    homeCardKey(
                      card
                    ) ===
                    saved.key
                );

              if (
                ci >= 0
              ) {
                ri =
                  index;
                break;
              }
            }
          }

          if (
            ri >= 0 ||
            (
              attempt >=
                60 &&
              rows.length
            )
          ) {
            ri =
              ri >= 0
                ? ri
                : Math.min(
                    saved.rowIndex,
                    rows.length -
                      1
                  );

            const row =
              rows[
                ri
              ];

            ci =
              ci >= 0
                ? ci
                : Math.min(
                    saved.cardIndex,
                    row.cards.length -
                      1
                  );

            rowIndex =
              ri;

            cardIndex =
              ci;

            homeReturnPending =
              false;

            zone =
              'library';

            /*
             * Restore scroll positions exactly once, after the Home target
             * exists. Replaying window/ancestor scroll every 100 ms fought
             * Jellyfin's own lazy layout and could leave Home offset or partial.
             */
            const vertical =
              saved.vertical
                ?.node
                ?.isConnected
                  ? saved.vertical
                      .node
                  :
                    saved.vertical
                      ?.id
                      ? document
                          .getElementById(
                            saved.vertical
                              .id
                          )
                      :
                        getVerticalScrollerForRow(
                          row
                        );

            const horizontal =
              saved.horizontal
                ?.node
                ?.isConnected
                  ? saved.horizontal
                      .node
                  :
                    saved.horizontal
                      ?.id
                      ? document
                          .getElementById(
                            saved.horizontal
                              .id
                          )
                      :
                        horizontalScrollerForRow(
                          row
                        );

            if (
              vertical &&
              saved.vertical
            ) {
              vertical.scrollTop =
                saved.vertical.top;
            }

            if (
              horizontal &&
              saved.horizontal
            ) {
              horizontal.scrollLeft =
                saved.horizontal.left;
            }

            ensureRowVisible(
              row
            );

            const card =
              row.cards[
                cardIndex
              ];

            revealCardHorizontally(
              row,
              card
            );

            showFocus(
              card
            );

            return;
          }
        }

        if (
          attempt <
          60
        ) {
          homeReturnTimer =
            setTimeout(
              () =>
                settle(
                  attempt +
                    1
                ),
              100
            );
        } else {
          homeReturnPending =
            false;

          enterHeader(
            true
          );
        }
      };

    settle(0);

    return true;
  }

  function beginHomePreferredFocus() {
    if (homeReturnPending && homeOrigin) return homeReturnTimer !== null || restoreHomeOrigin();
    const token =
      ++homeMediaSettleToken;

    rowIndex =
      0;

    cardIndex =
      0;

    mediaControlIndex =
      0;

    scrollEverythingToTop();

    const settle =
      () => {
        if (
          token !==
          homeMediaSettleToken ||
          (
            location.hash &&
            !location.hash.startsWith(
              '#/home'
            )
          ) ||
          detailRoot() ||
          playerPage() ||
          searchPageRoot() ||
          nativeLibraryPageRoot() ||
          drawerOpen()
        ) {
          return;
        }

        if (
          getMediaControls()
            .length
        ) {
          enterMediaBar(
            false
          );

          homeMediaSettleToken++;

          return;
        }

        rebuildRows();

        if (
          rows.length
        ) {
          zone =
            'library';

          selectRow(
            0,
            0
          );
        } else {
          enterHeader(
            true
          );
        }
      };

    settle();

    [
      120,
      300,
      650,
      1000,
      1600,
      2500
    ].forEach(
      delay =>
        setTimeout(
          settle,
          delay
        )
    );

    return true;
  }

  function restoreHomeAfterRoute() {
    if (
      location.hash &&
      !location.hash.startsWith('#/home')
    ) {
      return false;
    }

    if (
      detailRoot() ||
      playerPage() ||
      searchPageRoot() ||
      nativeLibraryPageRoot() ||
      drawerOpen()
    ) {
      return false;
    }

    return beginHomePreferredFocus();
  }

  function handleRouteSignal() {
    if (
      !resetOnRoute()
    ) {
      return;
    }

    clearTimeout(
      rebuildTimer
    );

    const settle =
      attempt => {
        const context =
          resolveContext();

        if (
          context.type === 'home' &&
          zone === 'route-reset'
        ) {
          restoreHomeAfterRoute();
        }

        maintainScopedObservers();

        /*
         * Jellyfin's SPA can update the hash before the destination page
         * is mounted. Keep retrying only while no real context has claimed
         * navigation. This is what makes Details focus appear without the
         * first D-pad press.
         */
        if (
          zone === 'route-reset' &&
          attempt < 4
        ) {
          rebuildTimer =
            setTimeout(
              () =>
                settle(
                  attempt + 1
                ),
              120 +
              attempt * 120
            );
        }
      };

    rebuildTimer =
      setTimeout(
        () =>
          settle(0),
        80
      );
  }

  // ============================================================
  // CONTEXT RESOLUTION


  // ============================================================

  function resolveContext() {
    resetOnRoute();

    if (
      keyboardRoot
    ) {
      return {
        type:
          'keyboard',

        root:
          keyboardRoot
      };
    }

    const watchlist =
      watchlistLayer();

    if (watchlist) {
      if (
        zone !==
          watchlist.type ||
        extContext !==
          watchlist.type ||
        !extTargetsStillValid(
          watchlist.root
        )
      ) {
        enterWatchlistLayer(
          watchlist
        );
      }

      return watchlist;
    }

    const pluginForm = [...document.querySelectorAll('.seerrfin-filter-panel,.seerrfin-profile-panel,.seerrfin-app-panel,[role="menu"],[role="listbox"]')].filter(visible).pop();
    if (pluginForm && !keyboardRoot) {
      enterNativeDialog(pluginForm);
      return { type: 'native-dialog', root: pluginForm };
    }

    const request =
      requestFormRoot();

    if (request) {
      zone =
        'request-form';

      const targets =
        requestFormTargets(
          request
        );

      setExt(
        'request-form',
        request,
        targets,

        request.querySelector(
          '.bst-season-option,' +
          '.bst-quality-option,' +
          'select,' +
          '[role="combobox"],' +
          '.bst-quality-continue'
        ) ||
        targets[0]
      );

      return {
        type:
          'request-form',

        root:
          request
      };
    }

    const seerrModal =
      seerrInfoModal();

    if (seerrModal) {
      zone =
        'seerr-modal';

      if (
        !extTargetsStillValid(
          seerrModal
        ) ||
        extContext !==
        'seerr-modal'
      ) {
        const targets =
          seerrActionTargets(
            seerrModal
          );

        setExt(
          'seerr-modal',
          seerrModal,
          targets,

          seerrModal.querySelector(
            '.bst-btn-request:not([disabled]),' +
            '.bst-btn-request-4k:not([disabled]),' +
            '.bst-btn-trailer:not([disabled])'
          ) ||
          targets[0]
        );
      }

      return {
        type:
          'seerr-modal',

        root:
          seerrModal
      };
    }

    const enhanced =
      enhancedInfoModal();

    if (enhanced) {
      zone =
        'enhanced-modal';

      {
        const targets =
          enhancedPrimaryTargets(
            enhanced
          );

        setExt(
          'enhanced-modal',
          enhanced,
          targets,

          enhanced.querySelector(
            '.jellyseerr-request-button:not([disabled]),' +
            '.jellyseerr-button-request:not([disabled])'
          ) ||
          targets[0]
        );
      }

      return {
        type:
          'enhanced-modal',

        root:
          enhanced
      };
    }

    const playerSheet =
      playerActionSheet();

    if (playerSheet) {
      if (
        zone !==
          'player-action-sheet' ||
        extContext !==
          'player-action-sheet' ||
        !extTargetsStillValid(
          playerSheet
        )
      ) {
        enterPlayerActionSheet(
          playerSheet
        );
      }

      return {
        type:
          'player-action-sheet',

        root:
          playerSheet
      };
    }

    const dialog =
      nativeDialog();

    if (dialog) {
      if (
        zone !==
          'native-dialog' ||
        extContext !==
          'native-dialog' ||
        !extTargetsStillValid(
          dialog
        )
      ) {
        enterNativeDialog(
          dialog
        );
      }

      return {
        type:
          'native-dialog',

        root:
          dialog
      };
    }

    const pauseScreen = enhancedPauseScreen();
    if (pauseScreen && playerPage()) {
      zone = 'enhanced-pause-screen';
      hideFocus();
      return { type: 'enhanced-pause-screen', root: pauseScreen };
    }

    if (drawerOpen()) {
      if (zone !== 'drawer') {
        enterDrawer(true);
      }

      return {
        type: 'drawer',
        root: mainDrawer()
      };
    }

    const player =
      playerPage();

    if (player) {
      ensurePlayerObserver(
        player
      );

      if (
        zone !==
        'player'
      ) {
        enterPlayer(
          player
        );
      }

      return {
        type:
          'player',

        root:
          player
      };
    }

    const search =
      searchPageRoot();

    if (search) {
      rebuildHeaderTargets();

      if (
        zone !==
        'header' &&
        zone !==
        'search-results'
      ) {
        zone =
          'search';

        const input =
          searchInput();

        if (input) {
          scrollSearchToTop(
            input,
            search
          );
        }
      }

      return {
        type:
          'search',

        root:
          search
      };
    }

    const details =
      detailRoot();

    if (details) {
      rebuildHeaderTargets();

      if (detailFocusRoot !== details) {
        detailFocusRoot = details;
        detailPrimaryPending = true;
      }
      const primary = detailPrimaryAction(details);
      const needsInitialPrimary = detailPrimaryPending && primary;

      if (
        zone !== 'detail' || extContext !== 'detail' ||
        !extTargetsStillValid(details) || needsInitialPrimary
      ) {
        enterDetail(details,
          zone !== 'detail' || extRoot !== details || !!needsInitialPrimary
        );
        if (primary) detailPrimaryPending = false;
      }

      return {
        type:
          'detail',

        root:
          details
      };
    }

    const seerrGrid =
      seerrGridRoot();

    if (seerrGrid) {
      const activeKey =
        activeMainTabKey();

      if (
        activeKey &&
        activeKey !==
          'watchlist'
      ) {
        parentMainTabKey =
          activeKey;
      }
      const cards =
        seerrGridCards(
          seerrGrid
        );

      const gridHasCurrentCard =
        cards.length ===
          0 ||
        extTargets.some(
          target =>
            cards.includes(
              target
            )
        );

      if (
        zone !==
          'seerr-grid' ||
        extContext !==
          'seerr-grid' ||
        !extTargetsStillValid(
          seerrGrid
        ) ||
        !gridHasCurrentCard
      ) {
        enterSeerrGrid(
          seerrGrid
        );
      }

      return {
        type:
          'seerr-grid',

        root:
          seerrGrid
      };
    }

    const nativeLibrary =
      nativeLibraryPageRoot();

    if (nativeLibrary) {
      if (
        zone ===
        'route-reset'
      ) {
        clearNativeLibraryState();

        nativeLibraryRoot =
          nativeLibrary;

        /*
         * A freshly opened Movies / TV library should begin on the
         * active Jellyfin tab (Movies or Shows), not the first poster.
         * Down from the tab still enters the library's native controls
         * and then its grid.
         */
        enterHeader(
          true
        );
      } else if (
        zone !== 'header' &&
        ![
          'native-controls',
          'native-grid',
          'native-alpha',
          'native-section-title'
        ].includes(zone)
      ) {
        enterNativeLibrary(
          nativeLibrary,
          false
        );
      } else if (
        nativeLibraryRoot !== nativeLibrary &&
        zone !== 'header'
      ) {
        enterNativeLibrary(
          nativeLibrary,
          false
        );
      }

      return {
        type: 'native-library',
        root: nativeLibrary
      };
    }

    const seerrRoot =
      seerrPageRoot();

    if (seerrRoot) {
      if (
        zone !==
        'seerr-library' &&
        zone !==
        'header'
      ) {
        enterSeerrDiscovery();
      }

      return {
        type:
          'seerr',

        root:
          seerrRoot
      };
    }

    const settings = settingsPageRoot();
    if (settings) {
      zone = 'settings';
      const targets = settingsControlTargets(settings);
      // Plugin pages start on their own content, not up in the header.
      const firstOnPage = settings.matches?.('#userPluginPreferencesPage,.userPreferencesPage') && /userpluginsettings/i.test(location.hash)
        ? targets.find(el => settings.contains(el))
        : null;
      setExt('settings', settings, targets, firstOnPage);
      return { type: 'settings', root: settings };
    }

    if (homeReturnPending && homeOrigin?.url === location.href && homeRowsRoot()) {
      if (homeReturnTimer === null) restoreHomeOrigin();
      return { type: 'home', root: homeRowsRoot() };
    }

    if (
      zone ===
        'route-reset' ||
      [
        'detail',
        'settings',
        'native-dialog',
        'watchlist',
        'watchlist-dialog',
        'request-form',
        'seerr-modal',
        'enhanced-modal',
        'player',
        'player-action-sheet',
        'enhanced-pause-screen'
      ].includes(
        zone
      )
    ) {
      restoreHomeAfterRoute();
    }

    return {
      type:
        'home',

      root:
        null
    };
  }

  // ============================================================
  // INPUT HANDLERS
  // ============================================================

  function handleHeader(
    event
  ) {
    if (
      isBackKey(
        event.key
      )
    ) {
      consume(
        event
      );

      return true;
    }

    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        ' '
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    consume(
      event
    );

    if (
      event.key ===
      'ArrowLeft'
    ) {
      moveHeader(
        'left'
      );

      return true;
    }

    if (
      event.key ===
      'ArrowRight'
    ) {
      moveHeader(
        'right'
      );

      return true;
    }

    if (
      event.key ===
      'ArrowDown'
    ) {
      headerDownDestination();

      return true;
    }

    if (
      event.key ===
      'Enter' ||
      event.key ===
      ' '
    ) {
      const target =
        headerTargets[
          headerIndex
        ];

      activateHeader();

      if (
        target?.matches(
          '.headerSearchButton'
        )
      ) {
        setTimeout(
          () => {
            const input =
              searchInput();

            const root =
              searchPageRoot();

            if (input) {
              zone =
                'search';

              scrollSearchToTop(
                input,
                root
              );
            }
          },
          250
        );
      }

      return true;
    }

    return true;
  }

  function handleRequestForm(
    event,
    root
  ) {
    if (
      selectMode &&
      handleSelectMode(
        event
      )
    ) {
      return true;
    }

    if (
      [
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      consume(
        event
      );

      closeModal(
        root
      );

      setTimeout(
        resolveContext,
        80
      );

      return true;
    }

    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        ' '
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    consume(
      event
    );

    if (
      !extTargetsStillValid(
        root
      ) ||
      extContext !==
      'request-form'
    ) {
      setExt(
        'request-form',
        root,
        requestFormTargets(
          root
        )
      );
    }

    if (
      event.key ===
      'Enter' ||
      event.key ===
      ' '
    ) {
      activateRequestTarget();

      setTimeout(
        () => {
          if (
            !selectMode
          ) {
            resolveContext();
          }
        },
        100
      );

      return true;
    }

    moveRequest(
      event.key
        .replace(
          'Arrow',
          ''
        )
        .toLowerCase(),
      root
    );

    return true;
  }

  function handlePopup(
    event,
    context
  ) {
    if (
      [
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      consume(
        event
      );

      closeModal(
        context.root
      );

      setTimeout(
        resolveContext,
        80
      );

      return true;
    }

    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        ' '
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    consume(
      event
    );

    if (
      context.type ===
        'enhanced-modal'
    ) {
      /*
       * Enhanced dynamically inserts Request, Download and status controls.
       * Rebuild the control set for every remote move, then navigate visual
       * rows deterministically so Request cannot become unreachable.
       */
      if (
        event.key ===
          'Enter' ||
        event.key ===
          ' '
      ) {
        const previous =
          extTargets[
            extIndex
          ];

        const targets =
          enhancedPrimaryTargets(
            context.root
          );

        setExt(
          'enhanced-modal',
          context.root,
          targets,
          previous ||
            targets.find(
              target =>
                target.matches?.(
                  '.jellyseerr-request-button:not([disabled]),' +
                  '.jellyseerr-modal-button-primary:not([disabled])'
                )
            ) ||
            targets[0]
        );

        activateUiControl(
          extTargets[
            extIndex
          ]
        );

        setTimeout(
          resolveContext,
          100
        );

        return true;
      }

      moveEnhancedPopup(
        event.key
          .replace(
            'Arrow',
            ''
          )
          .toLowerCase(),
        context.root
      );

      return true;
    }

    if (
      !extTargetsStillValid(
        context.root
      ) ||
      extContext !==
        context.type
    ) {
      setExt(
        context.type,
        context.root,
        seerrActionTargets(
          context.root
        )
      );
    }

    if (
      event.key ===
        'Enter' ||
      event.key ===
        ' '
    ) {
      click(
        extTargets[
          extIndex
        ]
      );

      setTimeout(
        resolveContext,
        100
      );

      return true;
    }

    moveExt(
      event.key
        .replace(
          'Arrow',
          ''
        )
        .toLowerCase()
    );

    return true;
  }

  function handleDetail(
    event,
    root
  ) {
    if (
      [
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      const back =
        document.querySelector(
          '.headerBackButton'
        ) ||
        headerTargets.find(
          el =>
            /^back$/i.test(
              el.getAttribute(
                'aria-label'
              ) ||
              ''
            )
        );

      if (
        back &&
        back.isConnected
      ) {
        consume(
          event
        );

        click(
          back
        );

        restoreParentMainTabAfterBackNavigation(
          root
        );

        return true;
      }

      return false;
    }

    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        ' '
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    detailPrimaryPending = false;

    consume(
      event
    );

    setExt('detail', root, buildDetailTargets(root));

    if (
      event.key ===
      'Enter' ||
      event.key ===
      ' '
    ) {
      const activationTarget =
        detailActivationTarget(
          extTargets[
            extIndex
          ]
        );

      if (activationTarget?.matches?.('select,input,textarea')) return activateUiControl(activationTarget);

      if (
        activationTarget?.matches?.(
          '.btnPlay,' +
          '.btnResume,' +
          '[data-action="play"],' +
          '[data-action="resume"]'
        ) ||
        activationTarget?.closest?.(
          '.mainDetailButtons'
        ) &&
        /^(play|resume)(\s|$)/i.test(
          (
            activationTarget.getAttribute?.(
              'aria-label'
            ) ||
            activationTarget.getAttribute?.(
              'title'
            ) ||
            activationTarget.textContent ||
            ''
          ).trim()
        )
      ) {
        showPlayerLaunchShield();
      }

      click(
        activationTarget
      );

      return true;
    }

    moveExt(
      event.key
        .replace(
          'Arrow',
          ''
        )
        .toLowerCase()
    );

    return true;
  }

  function handlePlayer(
    event,
    page
  ) {
    if (
      [
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      consume(
        event
      );

      exitPlayer();

      return true;
    }

    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        ' '
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    const upNextActions =
      playerUpNextControls();

    /*
     * Up Next is independent of the normal OSD and usually appears while that
     * OSD is hidden. Give the overlay first priority so D-pad input moves
     * between Start Now / Hide instead of merely waking the player controls.
     */
    if (
      upNextActions.length
    ) {
      consume(
        event
      );

      playerLane =
        'action';

      playerActionIndex =
        Math.max(
          0,
          Math.min(
            playerActionIndex,
            upNextActions.length -
              1
          )
        );

      if (
        event.key ===
          'ArrowLeft'
      ) {
        playerActionIndex =
          Math.max(
            0,
            playerActionIndex -
              1
          );
      } else if (
        event.key ===
          'ArrowRight'
      ) {
        playerActionIndex =
          Math.min(
            upNextActions.length -
              1,
            playerActionIndex +
              1
          );
      } else if (
        event.key ===
          'ArrowDown'
      ) {
        playerLane =
          'bottom';

        wakePlayer(
          page
        );

        return true;
      } else if (
        event.key ===
          'Enter' ||
        event.key ===
          ' '
      ) {
        click(
          upNextActions[
            playerActionIndex
          ]
        );

        playerLane =
          'bottom';

        setTimeout(
          () => {
            const live =
              playerPage();

            if (!live) {
              hideFocus();
              return;
            }

            if (
              playerUpNextControls()
                .length
            ) {
              playerLane =
                'action';

              showPlayerFocus();

              return;
            }

            if (
              playerSleeping(
                live
              )
            ) {
              hideFocus();
            } else {
              showPlayerFocus();
            }
          },
          80
        );

        return true;
      }

      showPlayerFocus();

      return true;
    }

    if (
      playerSleeping(
        page
      )
    ) {
      consume(
        event
      );

      if (event.key === 'Enter' || event.key === ' ') {
        togglePlayerPlayback(
          page
        );

        /*
         * Tapping OK while the OSD is hidden is the TV-style play/pause
         * gesture. If Jellyfin Enhanced did not claim the pause with its own
         * screen, immediately reveal Jellyfin's native OSD and focus Play/Pause.
         */
        setTimeout(
          () => {
            const live =
              playerPage();

            if (
              live &&
              !enhancedPauseScreen()
            ) {
              wakePlayer(
                live
              );
            }
          },
          30
        );

        return true;
      }

      wakePlayer(
        page
      );

      return true;
    }

    consume(
      event
    );

    keepPlayerOsdAlive();

    if (
      playerLane ===
      'bottom'
    ) {
      const controls =
        playerBottomControls(
          page
        );

      if (
        !controls.length
      ) {
        wakePlayer(
          page
        );

        return true;
      }

      if (
        event.key ===
        'ArrowLeft'
      ) {
        playerBottomIndex =
          Math.max(
            0,
            playerBottomIndex -
            1
          );
      } else if (
        event.key ===
        'ArrowRight'
      ) {
        playerBottomIndex =
          Math.min(
            controls.length -
            1,
            playerBottomIndex +
            1
          );
      } else if (
        event.key ===
        'ArrowDown'
      ) {
        if (
          playerSlider(
            page
          )
        ) {
          playerLane =
            'progress';
        }
      } else if (
        event.key ===
        'ArrowUp'
      ) {
        const actions =
          playerActionControls(
            page
          );

        if (
          actions.length
        ) {
          playerLane =
            'action';

          /*
           * Segment skips are a single action. Jellyfin's Up Next DOM puts
           * Start Now before Hide, so index zero is always the primary action.
           */
          playerActionIndex =
            0;
        } else {
          const top =
            playerTopControls(
              page
            );

          if (
            top.length
          ) {
            playerLane =
              'top';

            playerTopIndex =
              Math.max(
                0,
                Math.min(
                  playerTopIndex,
                  top.length -
                    1
                )
              );
          }
        }
      } else if (
        event.key ===
        'Enter' ||
        event.key ===
        ' '
      ) {
        click(
          controls[
            playerBottomIndex
          ]
        );
      }

      showPlayerFocus();

      return true;
    }

    if (
      playerLane ===
      'action'
    ) {
      const actions =
        playerActionControls(
          page
        );

      if (!actions.length) {
        playerLane =
          'bottom';

        showPlayerFocus();
        return true;
      }

      playerActionIndex =
        Math.max(
          0,
          Math.min(
            playerActionIndex,
            actions.length -
              1
          )
        );

      if (
        event.key ===
          'ArrowLeft'
      ) {
        playerActionIndex =
          Math.max(
            0,
            playerActionIndex -
              1
          );
      } else if (
        event.key ===
          'ArrowRight'
      ) {
        playerActionIndex =
          Math.min(
            actions.length -
              1,
            playerActionIndex +
              1
          );
      } else if (
        event.key ===
          'ArrowDown'
      ) {
        playerLane =
          'bottom';
      } else if (
        event.key ===
          'ArrowUp'
      ) {
        const top =
          playerTopControls(
            page
          );

        if (
          top.length
        ) {
          playerLane =
            'top';

          playerTopIndex =
            Math.max(
              0,
              Math.min(
                playerTopIndex,
                top.length -
                  1
              )
            );
        }
      } else if (
        event.key ===
          'Enter' ||
        event.key ===
          ' '
      ) {
        const target =
          actions[
            playerActionIndex
          ];

        click(
          target
        );

        /*
         * Skip/Start Now is transient. Return to the normal media-control
         * lane immediately instead of leaving focus on a disappearing button.
         */
        playerLane =
          'bottom';

        setTimeout(
          () => {
            const live =
              playerPage();

            if (
              live &&
              !playerSleeping(
                live
              )
            ) {
              showPlayerFocus();
            }
          },
          40
        );

        return true;
      }

      showPlayerFocus();

      return true;
    }

    if (
      playerLane ===
      'progress'
    ) {
      if (
        event.key ===
        'ArrowLeft'
      ) {
        scrubPlayer(
          'left'
        );
      } else if (
        event.key ===
        'ArrowRight'
      ) {
        scrubPlayer(
          'right'
        );
      } else if (
        event.key ===
        'ArrowUp'
      ) {
        resetPlayerScrub();

        playerLane =
          'bottom';
      }

      showPlayerFocus();

      return true;
    }

    if (
      playerLane ===
      'top'
    ) {
      const controls =
        playerTopControls(
          page
        );

      if (
        !controls.length
      ) {
        playerLane =
          'bottom';

        showPlayerFocus();

        return true;
      }

      if (
        event.key ===
        'ArrowLeft'
      ) {
        playerTopIndex =
          Math.max(
            0,
            playerTopIndex -
            1
          );
      } else if (
        event.key ===
        'ArrowRight'
      ) {
        playerTopIndex =
          Math.min(
            controls.length -
            1,
            playerTopIndex +
            1
          );
      } else if (
        event.key ===
        'ArrowDown'
      ) {
        const actions =
          playerActionControls(
            page
          );

        if (
          actions.length
        ) {
          playerLane =
            'action';

          playerActionIndex =
            0;
        } else {
          playerLane =
            'bottom';
        }
      } else if (
        event.key ===
        'Enter' ||
        event.key ===
        ' '
      ) {
        click(
          controls[
            playerTopIndex
          ]
        );
      }

      showPlayerFocus();

      return true;
    }

    return true;
  }

  function handleSeerr(
    event
  ) {
    const root =
      seerrPageRoot();

    if (!root) {
      return false;
    }

    if (
      zone ===
      'header'
    ) {
      return handleHeader(
        event
      );
    }

    if (
      isBackKey(
        event.key
      )
    ) {
      consume(
        event
      );

      focusMainTab(
        currentMainTabKey(),
        false
      );

      return true;
    }

    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        ' '
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    consume(
      event
    );

    rows =
      buildSeerrRows(
        root
      );

    if (
      !rows.length
    ) {
      return true;
    }

    rowIndex =
      Math.max(
        0,
        Math.min(
          rowIndex,
          rows.length -
          1
        )
      );

    cardIndex =
      Math.max(
        0,
        Math.min(
          cardIndex,
          rows[
            rowIndex
          ].cards.length -
          1
        )
      );

    zone =
      'seerr-library';

    if (
      event.key ===
      'ArrowLeft'
    ) {
      moveCardHorizontal(
        'left'
      );
    } else if (
      event.key ===
      'ArrowRight'
    ) {
      moveCardHorizontal(
        'right'
      );
    } else if (
      event.key ===
      'ArrowUp'
    ) {
      if (
        rowIndex ===
        0
      ) {
        enterHeader(
          true
        );
      } else {
        selectVerticalRow(
            rowIndex -
              1
          );
      }
    } else if (
      event.key ===
      'ArrowDown'
    ) {
      if (
        rowIndex <
        rows.length -
        1
      ) {
        selectVerticalRow(
            rowIndex +
              1
          );
      }
    } else if (
      event.key ===
      'Enter' ||
      event.key ===
      ' '
    ) {
      activateCurrentCard();
    }

    return true;
  }

  function handleSeerrGrid(
    event,
    root
  ) {
    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        ' ',
        'Escape',
        'BrowserBack',
        'GoBack'
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    consume(
      event
    );

    if (
      isBackKey(
        event.key
      )
    ) {
      const back =
        root.querySelector(
          '[data-grid-nav="back"]'
        );

      if (back) {
        click(
          back
        );
      }

      setTimeout(
        () =>
          focusMainTab(
            currentMainTabKey(),
            false
          ),
        100
      );

      return true;
    }

    const cards =
      seerrGridCards(
        root
      );

    const targets =
      seerrGridTargets(
        root,
        cards
      );

    if (
      !targets.length
    ) {
      return true;
    }

    const previous =
      extTargets[
        extIndex
      ];

    extContext =
      'seerr-grid';

    extRoot =
      root;

    extTargets =
      targets;

    let index =
      previous
        ?
          extTargets.indexOf(
            previous
          )
        :
          -1;

    if (
      index < 0
    ) {
      const firstCard =
        cards[0];

      index =
        firstCard
          ?
            extTargets.indexOf(
              firstCard
            )
          :
            0;
    }

    extIndex =
      Math.max(
        0,
        index
      );

    if (
      event.key ===
      'ArrowLeft'
    ) {
      moveExt(
        'left'
      );
    } else if (
      event.key ===
      'ArrowRight'
    ) {
      moveExt(
        'right'
      );
    } else if (
      event.key ===
      'ArrowUp'
    ) {
      moveExt(
        'up'
      );
    } else if (
      event.key ===
      'ArrowDown'
    ) {
      moveExt(
        'down'
      );
    } else if (
      event.key ===
      'Enter' ||
      event.key ===
      ' '
    ) {
      const target =
        extTargets[
          extIndex
        ];

      if (target) {
        click(
          target
        );

        setTimeout(
          resolveContext,
          80
        );
      }
    }

    return true;
  }

  function enterFirstHomeRowWithSettle() {
    const token =
      ++homeRowSettleToken;

    const settle =
      () => {
        if (
          token !==
          homeRowSettleToken ||
          zone !==
          'library'
        ) {
          return;
        }

        rebuildRows();

        if (
          !rows.length
        ) {
          return;
        }

        /*
         * Do not steal focus back after the user has already moved.
         * While the initial first-card selection is untouched, keep
         * refreshing row 0 briefly so a late Continue Watching /
         * Next Up row can insert above the faster-loading shelves.
         */
        if (
          rowIndex ===
          0 &&
          cardIndex ===
          0
        ) {
          selectRow(
            0,
            0
          );
        }
      };

    rowIndex =
      0;

    cardIndex =
      0;

    settle();

    [
      120,
      300,
      650,
      1000
    ].forEach(
      delay =>
        setTimeout(
          settle,
          delay
        )
    );

    return true;
  }

  function handleHome(
    event
  ) {
    homeMediaSettleToken++;
    ensureHomeRowsObserver();

    if (
      isBackKey(
        event.key
      )
    ) {
      consume(
        event
      );

      focusMainTab(
        'home',
        false
      );

      return true;
    }

    const target =
      event.target;

    if (
      target instanceof
      HTMLInputElement ||
      target instanceof
      HTMLTextAreaElement ||
      target instanceof
      HTMLSelectElement ||
      target?.isContentEditable
    ) {
      return false;
    }

    if (
      zone ===
      'header'
    ) {
      return handleHeader(
        event
      );
    }

    if (
      ![
        'library',
        'media'
      ].includes(
        zone
      )
    ) {
      rebuildRows();

      rowIndex =
        0;

      cardIndex =
        0;

      mediaControlIndex =
        0;

      if (
        rows.length
      ) {
        zone =
          'library';

        selectRow(
          0,
          0
        );
      } else if (
        getMediaControls()
          .length
      ) {
        zone =
          'media';

        enterMediaBar(
          false
        );
      } else {
        enterHeader(
          true
        );
      }
    }

    if (
      zone ===
      'media'
    ) {
      if (
        ![
          'ArrowLeft',
          'ArrowRight',
          'ArrowUp',
          'ArrowDown',
          'Enter'
        ].includes(
          event.key
        )
      ) {
        return false;
      }

      consume(
        event
      );

      const controls =
        getMediaControls();

      if (
        event.key ===
        'ArrowLeft'
      ) {
        mediaControlIndex =
          Math.max(
            0,
            mediaControlIndex -
            1
          );
      } else if (
        event.key ===
        'ArrowRight'
      ) {
        mediaControlIndex =
          Math.min(
            controls.length -
            1,
            mediaControlIndex +
            1
          );
      } else if (
        event.key ===
        'ArrowUp'
      ) {
        enterHeader(
          true
        );

        return true;
      } else if (
        event.key ===
        'ArrowDown'
      ) {
        zone =
          'library';

        enterFirstHomeRowWithSettle();

        return true;
      } else if (
        event.key ===
        'Enter'
      ) {
        activateMediaControl();

        return true;
      }

      showMediaControlFocus();

      return true;
    }

    refreshHomeRowsIfNeeded();

    const row =
      rows[
        rowIndex
      ];

    if (
      !row ||
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter'
      ].includes(
        event.key
      )
    ) {
      return false;
    }

    consume(
      event
    );

    if (
      event.key ===
      'ArrowLeft'
    ) {
      moveCardHorizontal(
        'left'
      );
    } else if (
      event.key ===
      'ArrowRight'
    ) {
      moveCardHorizontal(
        'right'
      );
    } else if (
      event.key ===
      'ArrowDown'
    ) {
      moveHomeDown();
    } else if (
      event.key ===
      'ArrowUp'
    ) {
      if (
        rowIndex ===
        0
      ) {
        // No visible banner (hidden, or not installed): go to the header
        // instead of leaving the selection stuck on the first row.
        if (
          !enterMediaBar(
            false
          )
        ) {
          enterHeader(
            true
          );
        }
      } else {
        selectVerticalRow(
            rowIndex -
              1
          );
      }
    } else if (
      event.key ===
      'Enter'
    ) {
      activateCurrentCard();
    }

    return true;
  }

  // ============================================================
  // MASTER INPUT ROUTER
  // ============================================================

  function handleNavigationKeyDown(
    event
  ) {
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }

    if (event.key !== 'ArrowDown') cancelPendingHomeDown();
    if (homeReturnPending && homeOrigin?.url === location.href && event.key.startsWith('Arrow')) {
      homeReturnPending = false;
      homeReturnToken++;
      clearTimeout(homeReturnTimer);
      homeReturnTimer = null;
    }

    if (
      keyboardRoot
    ) {
      handleKeyboard(
        event
      );

      return;
    }

    if (
      selectMode &&
      handleSelectMode(
        event
      )
    ) {
      return;
    }

    const context =
      resolveContext();

    if (context.type === 'settings') {
      handleSettings(event, context.root);
      return;
    }

    if (
      context.type ===
        'watchlist' ||
      context.type ===
        'watchlist-dialog'
    ) {
      handleWatchlist(
        event,
        context
      );

      return;
    }

    if (context.type === 'enhanced-pause-screen') {
      handleEnhancedPauseScreen(event, context.root);
      return;
    }

    if (
      context.type ===
      'player-action-sheet'
    ) {
      handlePlayerActionSheet(
        event,
        context.root
      );

      return;
    }

    if (
      context.type ===
      'native-dialog'
    ) {
      handleNativeDialog(
        event,
        context.root
      );

      return;
    }

    if (
      context.type ===
      'drawer'
    ) {
      handleDrawer(
        event
      );

      return;
    }

    if (
      context.type ===
      'keyboard'
    ) {
      handleKeyboard(
        event
      );

      return;
    }

    if (
      context.type ===
      'request-form'
    ) {
      handleRequestForm(
        event,
        context.root
      );

      return;
    }

    if (
      context.type ===
      'seerr-modal' ||
      context.type ===
      'enhanced-modal'
    ) {
      handlePopup(
        event,
        context
      );

      return;
    }

    if (
      context.type ===
      'player'
    ) {
      handlePlayer(
        event,
        context.root
      );

      return;
    }

    if (
      context.type ===
      'search'
    ) {
      handleSearch(
        event,
        context.root
      );

      return;
    }

    if (
      context.type ===
      'detail'
    ) {
      handleDetail(
        event,
        context.root
      );

      return;
    }

    if (
      context.type ===
      'native-library'
    ) {
      handleNativeLibrary(
        event,
        context.root
      );

      return;
    }

    if (
      context.type ===
      'seerr-grid'
    ) {
      handleSeerrGrid(
        event,
        context.root
      );

      return;
    }

    if (
      context.type ===
      'seerr'
    ) {
      handleSeerr(
        event
      );

      return;
    }

    handleHome(
      event
    );
  }

  function handleKeyDown(
    event
  ) {
    if (event.__jellynavNative) return;
    keyPressCount++;
    wakeFocusTracking();
    if (nativeEditingControl) {
      if (!nativeEditingControl.isConnected) nativeEditingControl = null;
      else if (isBackKey(event.key) || event.key === 'Enter') {
        consume(event);
        const control = nativeEditingControl;
        nativeEditingControl = null;
        control.blur();
        showFocusElement(control);
        return;
      } else return;
    }
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }

    if (
      event.key ===
      'Enter'
    ) {
      startEnterHold(
        event
      );

      return;
    }

    if (
      isBackKey(
        event.key
      )
    ) {
      startBackHold(
        event
      );

      return;
    }

    handleNavigationKeyDown(
      event
    );
  }

  function handleKeyUp(
    event
  ) {
    if (event.__jellynavNative) return;
    if (
      event.key ===
        'ArrowLeft' ||
      event.key ===
        'ArrowRight'
    ) {
      if (
        playerScrubDirection
      ) {
        commitPlayerScrub();
      }
    }

    if (
      event.key ===
      'Enter'
    ) {
      finishEnterHold(
        event
      );

      return;
    }

    if (
      isBackKey(
        event.key
      )
    ) {
      finishBackHold(
        event
      );
    }
  }

  // ============================================================
  // CLEANUP
  // ============================================================

  function cleanup() {
    document.documentElement.classList.remove('jellynav');
    hideFocus();
    homeReturnToken++;
    clearTimeout(homeReturnTimer);
    cancelPendingHomeDown();
    homeRowsObserver?.disconnect();
    homeRowsObserver = null;
    homeRowsObserverRoot = null;
    universalHomeToken++;
    homeMediaSettleToken++;
    homeRowSettleToken++;
    window.removeEventListener(
      'keydown',
      handleKeyDown,
      true
    );

    window.removeEventListener(
      'keyup',
      handleKeyUp,
      true
    );

    window.removeEventListener(
      'hashchange',
      handleRouteSignal
    );

    window.removeEventListener(
      'popstate',
      handleRouteSignal
    );

    clearTimeout(searchResultsTimer);
    clearInterval(mediaBarRepairTimer);
    document.removeEventListener('scroll', wakeFocusTracking, { capture: true });
    window.removeEventListener('resize', wakeFocusTracking);
    clearTimeout(focusIdleTimer);

    globalObserver
      ?.disconnect();

    disconnectMediaObserver();
    disconnectPlayerObserver();
    pauseScreenObserver?.disconnect();
    pauseScreenObserver = null;
    pauseScreenObserverRoot = null;
    detailObserver?.disconnect();
    detailObserver = null;
    detailObserverRoot = null;

    [
      rebuildTimer,
      contextRefreshTimer,
      mediaBarTimer,
      playerWakeTimer,
      enterLongTimer,
      backLongTimer,
      observerMaintenanceTimer,
      postHeaderTimer,
      universalHomeTimer
    ].forEach(
      timer => {
        if (timer) {
          clearTimeout(
            timer
          );
        }
      }
    );

    if (focusArrivalAnimation) {
      try {
        focusArrivalAnimation.cancel();
      } catch (_) {}

      focusArrivalAnimation =
        null;
    }

    lastFocusMetrics =
      null;

    enterHeld =
      false;

    enterLongTriggered =
      false;

    backHeld =
      false;

    backLongTriggered =
      false;

    backPressStartedAt =
      0;

    backRepeatSeen =
      false;

    resetPlayerScrub();

    clearTimeout(
      keyboardSearchTimer
    );

    keyboardSearchTimer =
      null;

    keyboardRoot
      ?.remove();

    removePlayerLaunchShield();

    focusRing
      ?.remove();

    injectedStyle
      ?.remove();

    drawerStyle
      ?.remove();

    keyboardRoot =
      null;

    keyboardInput =
      null;

    keyboardValue =
      '';

    keyboardLiveSearch =
      false;

    focusRing =
      null;

    injectedStyle =
      null;

    drawerStyle =
      null;

    clearNativeLibraryState();

    watchlistRowsCacheRoot =
      null;

    watchlistRowsCache =
      [];

    watchlistRowsDirty =
      true;

    selectMode =
      null;

    delete window
      .__JF_LIBRARY_TEST_CLEANUP__;

    delete window
      .__JF_LIBRARY_TEST_API__;

    delete window
      .__JELLYFIN_TV_REMOTE__;
  }

  // ============================================================
  // DEBUG API
  // ============================================================

  window
    .__JF_LIBRARY_TEST_CLEANUP__ =
    cleanup;

  window
    .__JELLYFIN_TV_REMOTE__ = {
      version:
        VERSION,

      watchlistKeyOwnership:
        true,

      cleanup,

      refresh:
        refreshJellyfin,

      wakePlayer:
        () => {
          const page =
            playerPage();

          if (page) {
            wakePlayer(
              page
            );
          }
        },

      nativeOsdCommand:
        nativePlayerOsdCommand,

      openKeyboard:
        () => {
          const input =
            searchInput();

          if (input) {
            openKeyboard(
              input
            );
          }
        },

      state:
        () => {
          const page =
            playerPage();

          const bottom =
            playerBottomElement(
              page
            );

          return {
            version:
              VERSION,

            zone,

            rowIndex,
            cardIndex,
            homeRows: rows.length,
            homeLazyLoading: {
              rowsDirty: homeRowsDirty,
              waitingForNextRow: !!pendingHomeDown,
              observerActive: !!homeRowsObserver
            },

            mediaControlIndex,
            headerIndex,

            drawerIndex,
            nativeLibraryRow,
            nativeLibraryCol,
            nativeLibraryRows:
              nativeLibraryRows.length,
            nativeLibraryControls:
              nativeLibraryControlsCache.length,
            nativeAlphaIndex,
            nativeAlphaTargets:
              nativeAlphaTargetsCache.length,

            extContext,
            extIndex,

            extTargets:
              extTargets.length,

            playerLane,

            playerBottomIndex,
            playerTopIndex,
            playerActionIndex,

            playerSleeping:
              playerSleeping(
                page
              ),

            playerBottomClasses:
              bottom?.className ||
              null,

            keyboardOpen:
              !!keyboardRoot,

            enterHeld,

            longPressMs:
              LONG_PRESS_REFRESH_MS,

            observers: {
              global:
                !!globalObserver,

              media:
                !!mediaObserver,

              player:
                !!playerObserver
            },

            context:
              resolveContext()
                .type
          };
        }
    };

  window
    .__JF_LIBRARY_TEST_API__ =
    window
      .__JELLYFIN_TV_REMOTE__;

  // ============================================================
  // START
  // ============================================================

  installStyles();
  installDrawerStyles();

  rebuildRows();
  rebuildHeaderTargets();

  const initialMainTab =
    headerTargets.find(
      target =>
        mainTabKey(
          target
        ) &&
        (
          target.classList.contains(
            'emby-tab-button-active'
          ) ||
          target.getAttribute(
            'aria-selected'
          ) ===
            'true'
        )
    );

  rememberParentMainTab(
    initialMainTab
  );

  /*
   * Pages that swap the whole home screen (JellyStream switching services)
   * ask for a fresh start: forget every row's remembered card and scroll
   * position and drop the selection back at the top of the page.
   * Fire with: document.dispatchEvent(new CustomEvent('jellynav:reset'))
   */
  document.addEventListener(
    'jellynav:reset',
    (event) => {
      /*
       * detail.focus: an element to select once the new rows are read
       * (a page that swapped its content, e.g. JellyStream's library view)
       */
      const focusEl = event?.detail?.focus;
      if (focusEl && focusEl.isConnected) {
        homeMediaSettleToken++;
        homeRowSettleToken++;
        homeOrigin = null;
        homeReturnPending = false;
        const pick = () => {
          rebuildRows();
          const index = rows.findIndex(row => row.cards.some(card => card === focusEl || card.contains(focusEl) || focusEl.contains(card)));
          if (index < 0) return false;
          const card = rows[index].cards.findIndex(c => c === focusEl || c.contains(focusEl) || focusEl.contains(c));
          zone = 'library';
          selectRow(index, Math.max(0, card));
          return true;
        };
        if (!pick()) setTimeout(pick, 120);
        return;
      }
      rowNavigationMemory.clear();
      homeOrigin = null;
      homeReturnPending = false;
      if (homeReturnTimer !== null) {
        clearTimeout(homeReturnTimer);
        homeReturnTimer = null;
      }
      if (resolveContext().type === 'home') {
        beginHomePreferredFocus();
      }
    }
  );

  /*
   * Let other page scripts (Home Extras, JellyMark) know JellyNav is running,
   * so they can switch to their lighter TV mode. Nothing depends on this.
   */
  document.documentElement.classList.add('jellynav');
  try {
    document.dispatchEvent(new CustomEvent('jellynav:ready', { detail: { version: VERSION } }));
  } catch (_) {}

  createFocusRing();

  window.addEventListener(
    'keydown',
    handleKeyDown,
    true
  );

  window.addEventListener(
    'keyup',
    handleKeyUp,
    true
  );

  window.addEventListener(
    'hashchange',
    handleRouteSignal
  );

  window.addEventListener(
    'popstate',
    handleRouteSignal
  );

  document.addEventListener('scroll', wakeFocusTracking, { capture: true, passive: true });
  window.addEventListener('resize', wakeFocusTracking, { passive: true });

  // Media Bar may load after JellyNav and reload its slides later: check every few seconds (cheap: a few property reads).
  mediaBarRepairTimer = setInterval(repairMediaBarAutoplay, 3000);
  setTimeout(repairMediaBarAutoplay, 500);

  installGlobalObserver();
  ensureMediaObserver();

  const initial =
    resolveContext();

  if (
    initial.type ===
    'home'
  ) {
    beginHomePreferredFocus();
  }

  maintainScopedObservers();

  console.log(
    '[JF TV Navigation] Loaded',
    VERSION,
    `Long OK refresh: ${LONG_PRESS_REFRESH_MS}ms`
  );
})();
