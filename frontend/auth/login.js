(function () {
  "use strict";

  const byId = function () {
    for (const id of arguments) {
      const element = document.getElementById(id);

      if (element) {
        return element;
      }
    }

    return null;
  };

  const state = {
    username: "",
    password: "",
    fullName: "",
    email: "",
    requiresFaceId: true,
    stream: null,
    landmarker: null,
    animationId: 0,
    phaseIndex: 0,
    holdSince: 0,
    lastVideoTime: -1,
    submitting: false
  };

  const phases = [
    {
      key: "center1",
      label: "Posisikan wajah di tengah"
    },
    {
      key: "left",
      label: "Hadapkan wajah sedikit ke kiri"
    },
    {
      key: "right",
      label: "Hadapkan wajah sedikit ke kanan"
    },
    {
      key: "center2",
      label: "Kembali menghadap tengah"
    },
    {
      key: "blink",
      label: "Kedipkan kedua mata"
    }
  ];

  const step1Button = byId(
    "btnStep1",
    "checkCredentials",
    "next1"
  );

  const step2Button = byId(
    "btnStep2",
    "startFaceId",
    "next2"
  );

  const usernameInput = byId("username");
  const passwordInput = byId("password");

  const fullNameInput = byId(
    "full_name",
    "fullName"
  );

  const emailInput = byId("email");

  const video = byId(
    "video",
    "faceVideo"
  );

  const faceMessage = byId(
    "faceMsg",
    "cameraMessage"
  );

  const faceRing = byId(
    "ring",
    "faceRing"
  );

  const status1 = byId("status1", "st1");
  const status2 = byId("status2", "st2");
  const status3 = byId("status3", "st3");

  function fatal(message) {
    console.error("[P6 LOGIN]", message);

    const box = document.createElement("div");

    box.className = "swatch-p6-runtime-error";
    box.textContent = message;

    const target = (
      document.querySelector(".card")
      || document.querySelector("main")
      || document.body
    );

    target.prepend(box);
  }

  function requiredElementsAvailable() {
    const missing = [];

    const required = [
      ["username", usernameInput],
      ["password", passwordInput],
      ["button tahap 1", step1Button],
      ["nama lengkap", fullNameInput],
      ["email", emailInput],
      ["button tahap 2", step2Button],
      ["video kamera", video],
      ["pesan kamera", faceMessage]
    ];

    required.forEach(function (item) {
      if (!item[1]) {
        missing.push(item[0]);
      }
    });

    if (missing.length) {
      fatal(
        "Struktur UI lama tidak lengkap: "
        + missing.join(", ")
      );

      return false;
    }

    return true;
  }

  function showStep(number) {
    const steps = document.querySelectorAll(
      ".screen, .step"
    );

    steps.forEach(function (element) {
      element.classList.remove("active");

      if (element.hasAttribute("hidden")) {
        element.hidden = true;
      }
    });

    const target = byId("step" + number);

    if (!target) {
      fatal("Tahap login " + number + " tidak ditemukan.");
      return;
    }

    target.classList.add("active");
    target.hidden = false;

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }

  function setStatus(element, message, type) {
    if (!element) {
      return;
    }

    element.textContent = message;
    element.className = (
      "status"
      + (type ? " " + type : "")
    );
  }

  function setFace(message, type) {
    if (faceMessage) {
      faceMessage.textContent = message;

      faceMessage.className = (
        "cam-msg"
        + (type ? " " + type : "")
      );
    }

    if (faceRing) {
      faceRing.className = (
        "ring"
        + (type ? " " + type : "")
      );
    }
  }

  function setBusy(button, busy, busyText) {
    if (!button) {
      return;
    }

    if (!button.dataset.originalText) {
      button.dataset.originalText =
        button.textContent.trim();
    }

    button.disabled = busy;

    button.textContent = busy
      ? busyText
      : button.dataset.originalText;
  }

  async function postJson(url, payload) {
    const controller = new AbortController();

    const timeout = setTimeout(function () {
      controller.abort();
    }, 20000);

    try {
      const response = await fetch(url, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload || {})
      });

      let data = {};

      try {
        data = await response.json();
      } catch (_) {
        data = {};
      }

      if (!response.ok || data.ok === false) {
        throw new Error(
          data.error
          || data.detail
          || data.message
          || "Request gagal (HTTP "
          + response.status
          + ")"
        );
      }

      return data;

    } finally {
      clearTimeout(timeout);
    }
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
      value
    );
  }

  function stopCamera() {
    if (state.animationId) {
      cancelAnimationFrame(state.animationId);
      state.animationId = 0;
    }

    if (state.stream) {
      state.stream
        .getTracks()
        .forEach(function (track) {
          track.stop();
        });

      state.stream = null;
    }

    if (video) {
      video.srcObject = null;
    }
  }

  async function loadLandmarker() {
    if (state.landmarker) {
      return state.landmarker;
    }

    setStatus(
      status3,
      "Memuat mesin Face ID...",
      "warn"
    );

    const visionModule = await import(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs"
    );

    const vision = await visionModule
      .FilesetResolver
      .forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
      );

    const options = {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task",
        delegate: "GPU"
      },
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
      runningMode: "VIDEO",
      numFaces: 1
    };

    try {
      state.landmarker =
        await visionModule.FaceLandmarker
          .createFromOptions(
            vision,
            options
          );

    } catch (gpuError) {
      console.warn(
        "[P6 LOGIN] GPU gagal, memakai CPU.",
        gpuError
      );

      options.baseOptions.delegate = "CPU";

      state.landmarker =
        await visionModule.FaceLandmarker
          .createFromOptions(
            vision,
            options
          );
    }

    return state.landmarker;
  }

  function metrics(landmarks, result) {
    const xs = landmarks.map(function (point) {
      return point.x;
    });

    const ys = landmarks.map(function (point) {
      return point.y;
    });

    const minX = Math.min.apply(null, xs);
    const maxX = Math.max.apply(null, xs);
    const minY = Math.min.apply(null, ys);
    const maxY = Math.max.apply(null, ys);

    const cheekA = landmarks[234];
    const cheekB = landmarks[454];
    const nose = landmarks[1];

    const cheekWidth = Math.max(
      Math.abs(cheekB.x - cheekA.x),
      0.001
    );

    const cheekCenter = (
      cheekA.x + cheekB.x
    ) / 2;

    const categories = (
      result.faceBlendshapes
      && result.faceBlendshapes[0]
      && result.faceBlendshapes[0].categories
    ) || [];

    function score(name) {
      const found = categories.find(
        function (item) {
          return item.categoryName === name;
        }
      );

      return found ? found.score : 0;
    }

    return {
      width: maxX - minX,
      height: maxY - minY,
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2,
      yaw: (
        nose.x - cheekCenter
      ) / cheekWidth,
      blinkLeft: score("eyeBlinkLeft"),
      blinkRight: score("eyeBlinkRight")
    };
  }

  function phaseValid(value) {
    const phase = phases[state.phaseIndex].key;

    const sizeOkay = (
      value.width > 0.21
      && value.width < 0.76
      && value.height > 0.29
      && value.height < 0.90
    );

    const positionOkay = (
      Math.abs(value.centerX - 0.5) < 0.18
      && Math.abs(value.centerY - 0.48) < 0.21
    );

    const centered = (
      sizeOkay
      && positionOkay
      && Math.abs(value.yaw) < 0.065
    );

    /*
     * Preview mirror.
     * Koordinat MediaPipe tetap mengikuti frame asli.
     */
    const left = (
      sizeOkay
      && positionOkay
      && value.yaw > 0.10
    );

    const right = (
      sizeOkay
      && positionOkay
      && value.yaw < -0.10
    );

    if (phase === "center1") {
      return centered;
    }

    if (phase === "left") {
      return left;
    }

    if (phase === "right") {
      return right;
    }

    if (phase === "center2") {
      return centered;
    }

    if (phase === "blink") {
      return (
        centered
        && value.blinkLeft > 0.40
        && value.blinkRight > 0.40
      );
    }

    return false;
  }

  function captureFace() {
    const canvas = document.createElement("canvas");

    canvas.width = video.videoWidth || 960;
    canvas.height = video.videoHeight || 720;

    canvas
      .getContext("2d", {
        alpha: false
      })
      .drawImage(
        video,
        0,
        0,
        canvas.width,
        canvas.height
      );

    /*
     * Canvas tidak mirror.
     * Mirror hanya tampilan preview.
     */
    return canvas.toDataURL(
      "image/jpeg",
      0.88
    );
  }

  async function finishLoginWithoutFaceId() {
    if (state.submitting) {
      return;
    }

    state.submitting = true;

    setBusy(
      step2Button,
      true,
      "Memverifikasi..."
    );

    setStatus(
      status2,
      "Memverifikasi data tanpa Face ID...",
      "warn"
    );

    try {
      const result = await postJson(
        "/api/register/login-face-verify/",
        {
          username: state.username,
          password: state.password,
          full_name: state.fullName,
          name: state.fullName,
          email: state.email,
          face_image: ""
        }
      );

      setStatus(
        status2,
        result.message
        || "Login berhasil. Membuka dashboard...",
        "ok"
      );

      const destination = (
        result.redirect_url
        || result.redirect
        || result.next
        || "/app/dashboard"
      );

      window.location.replace(destination);

    } catch (error) {
      state.submitting = false;

      setStatus(
        status2,
        error.message
        || "Data nama atau email tidak cocok.",
        "err"
      );

      setBusy(
        step2Button,
        false,
        ""
      );
    }
  }

  async function finishLogin() {
    if (state.submitting) {
      return;
    }

    state.submitting = true;

    const faceImage = captureFace();

    stopCamera();

    setFace(
      "Face ID valid",
      "ok"
    );

    setStatus(
      status3,
      "Memverifikasi Face ID...",
      "warn"
    );

    try {
      const result = await postJson(
        "/api/register/login-face-verify/",
        {
          username: state.username,
          password: state.password,
          full_name: state.fullName,
          name: state.fullName,
          email: state.email,
          face_image: faceImage
        }
      );

      setStatus(
        status3,
        result.message
        || "Face ID berhasil. Membuka dashboard...",
        "ok"
      );

      const destination = (
        result.redirect_url
        || result.redirect
        || result.next
        || "/app/dashboard"
      );

      setTimeout(function () {
        window.location.replace(destination);
      }, 500);

    } catch (error) {
      state.submitting = false;

      setFace(
        "Face ID belum cocok",
        "err"
      );

      setStatus(
        status3,
        error.message
        || "Face ID belum cocok.",
        "err"
      );
    }
  }

  function advancePhase() {
    state.phaseIndex += 1;
    state.holdSince = 0;

    if (state.phaseIndex >= phases.length) {
      setFace(
        "Face ID berhasil diverifikasi",
        "ok"
      );

      finishLogin();
      return;
    }

    setFace(
      phases[state.phaseIndex].label,
      "warn"
    );
  }

  function detectLoop() {
    if (
      !state.stream
      || !state.landmarker
      || state.submitting
    ) {
      return;
    }

    if (
      video.readyState < 2
      || !video.videoWidth
    ) {
      state.animationId =
        requestAnimationFrame(detectLoop);
      return;
    }

    if (video.currentTime === state.lastVideoTime) {
      state.animationId =
        requestAnimationFrame(detectLoop);
      return;
    }

    state.lastVideoTime = video.currentTime;

    const now = performance.now();

    let result;

    try {
      result = state.landmarker.detectForVideo(
        video,
        now
      );
    } catch (_) {
      state.animationId =
        requestAnimationFrame(detectLoop);
      return;
    }

    const landmarks = (
      result.faceLandmarks
      && result.faceLandmarks[0]
    );

    if (!landmarks) {
      state.holdSince = 0;

      setFace(
        "Wajah belum terlihat jelas",
        "warn"
      );

      state.animationId =
        requestAnimationFrame(detectLoop);
      return;
    }

    const value = metrics(
      landmarks,
      result
    );

    const valid = phaseValid(value);

    if (valid) {
      if (!state.holdSince) {
        state.holdSince = now;
      }

      const required = (
        phases[state.phaseIndex].key === "blink"
          ? 160
          : 650
      );

      if (now - state.holdSince >= required) {
        advancePhase();
      } else {
        setFace(
          phases[state.phaseIndex].label
          + " — tahan sebentar",
          "ok"
        );
      }

    } else {
      state.holdSince = 0;

      setFace(
        phases[state.phaseIndex].label,
        "warn"
      );
    }

    state.animationId =
      requestAnimationFrame(detectLoop);
  }

  async function startCamera() {
    stopCamera();

    state.phaseIndex = 0;
    state.holdSince = 0;
    state.lastVideoTime = -1;
    state.submitting = false;

    setFace(
      phases[0].label,
      "warn"
    );

    try {
      await loadLandmarker();

      state.stream =
        await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: {
              ideal: 960
            },
            height: {
              ideal: 720
            }
          },
          audio: false
        });

      video.srcObject = state.stream;

      await video.play();

      setStatus(
        status3,
        "Ikuti instruksi di dalam kamera.",
        "ok"
      );

      detectLoop();

    } catch (error) {
      stopCamera();

      setFace(
        "Kamera tidak dapat dibuka",
        "err"
      );

      setStatus(
        status3,
        (
          "Kamera atau Face ID gagal dimuat: "
          + (
            error.message
            || error.name
            || "unknown error"
          )
        ),
        "err"
      );
    }
  }

  if (!requiredElementsAvailable()) {
    return;
  }

  step1Button.addEventListener(
    "click",
    async function () {
      state.username =
        usernameInput.value.trim();

      state.password =
        passwordInput.value;

      if (
        !state.username
        || !state.password
      ) {
        setStatus(
          status1,
          "Username dan password wajib diisi.",
          "err"
        );
        return;
      }

      setBusy(
        step1Button,
        true,
        "Memeriksa..."
      );

      setStatus(
        status1,
        "Memeriksa username dan password...",
        "warn"
      );

      try {
        const credentialResult = await postJson(
          "/api/register/login-check-credentials/",
          {
            username: state.username,
            password: state.password
          }
        );

        state.requiresFaceId = (
          credentialResult.requires_face_id !== false
        );

        setStatus(
          status1,
          "Akun valid.",
          "ok"
        );

        if (
          credentialResult.direct_dashboard
        ) {
          setStatus(
            status1,
            "Login Admin HSSE berhasil. Membuka Dashboard...",
            "ok"
          );

          window.location.replace(
            credentialResult.redirect
            || "/app/dashboard"
          );

          return;
        }

        showStep(2);

      } catch (error) {
        setStatus(
          status1,
          error.message
          || "Username atau password salah.",
          "err"
        );

      } finally {
        setBusy(
          step1Button,
          false,
          ""
        );
      }
    }
  );

  step2Button.addEventListener(
    "click",
    async function () {
      state.fullName =
        fullNameInput.value
          .trim()
          .replace(/\s+/g, " ");

      state.email =
        emailInput.value
          .trim()
          .toLowerCase();

      if (state.fullName.length < 3) {
        setStatus(
          status2,
          "Nama lengkap wajib diisi.",
          "err"
        );
        return;
      }

      if (!validEmail(state.email)) {
        setStatus(
          status2,
          "Alamat email tidak valid.",
          "err"
        );
        return;
      }

      setStatus(
        status2,
        "Data approval siap diverifikasi.",
        "ok"
      );

      if (!state.requiresFaceId) {
        await finishLoginWithoutFaceId();
        return;
      }

      showStep(3);

      await startCamera();
    }
  );

  const backButtons = document.querySelectorAll(
    '[id^="back"], .back'
  );

  backButtons.forEach(function (button) {
    button.addEventListener(
      "click",
      function (event) {
        if (
          button.tagName.toLowerCase() === "a"
          && button.getAttribute("href")
        ) {
          return;
        }

        event.preventDefault();
        stopCamera();
        showStep(1);
      }
    );
  });

  window.addEventListener(
    "beforeunload",
    stopCamera
  );

  /*
   * Bersihkan service worker/cache lama penyebab
   * halaman blank atau loading.
   */
  try {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then(function (registrations) {
          registrations.forEach(
            function (registration) {
              registration.unregister();
            }
          );
        });
    }

    if ("caches" in window) {
      caches.keys().then(function (keys) {
        keys.forEach(function (key) {
          caches.delete(key);
        });
      });
    }
  } catch (error) {
    console.warn(
      "[P6 LOGIN] Cache cleanup dilewati.",
      error
    );
  }

  showStep(1);

  console.info(
    "[P6 LOGIN] Old UI restored with clean runtime."
  );
})();

/* SWATCH_P6_LOGIN_CAMERA_MATCH_REGISTER_RUNTIME_START */
(function () {
  "use strict";

  const selector = [
    "video#faceVideo",
    "video#video",
    ".camera video",
    ".camera-box video",
    ".camera-wrap video",
    ".face-camera video"
  ].join(",");

  function applyToVideo(video) {
    if (
      !video
      || video.tagName !== "VIDEO"
    ) {
      return;
    }

    const transform = (
      video.style
        .getPropertyValue("transform")
        .replace(/\s+/g, "")
    );

    const priority = (
      video.style
        .getPropertyPriority("transform")
    );

    if (
      transform !== "scaleX(-1)"
      || priority !== "important"
    ) {
      video.style.setProperty(
        "transform",
        "scaleX(-1)",
        "important"
      );
    }

    const webkitTransform = (
      video.style
        .getPropertyValue("-webkit-transform")
        .replace(/\s+/g, "")
    );

    const webkitPriority = (
      video.style
        .getPropertyPriority("-webkit-transform")
    );

    if (
      webkitTransform !== "scaleX(-1)"
      || webkitPriority !== "important"
    ) {
      video.style.setProperty(
        "-webkit-transform",
        "scaleX(-1)",
        "important"
      );
    }

    video.setAttribute(
      "data-p6-camera-orientation",
      "match-register"
    );
  }

  function apply(root) {
    if (!root) {
      return;
    }

    if (
      root.tagName === "VIDEO"
      && root.matches(selector)
    ) {
      applyToVideo(root);
    }

    if (root.querySelectorAll) {
      root
        .querySelectorAll(selector)
        .forEach(applyToVideo);
    }
  }

  function boot() {
    apply(document);

    document
      .querySelectorAll(selector)
      .forEach(function (video) {
        [
          "loadedmetadata",
          "loadeddata",
          "play",
          "playing"
        ].forEach(function (eventName) {
          video.addEventListener(
            eventName,
            function () {
              applyToVideo(video);
            }
          );
        });
      });

    const observer = new MutationObserver(
      function (mutations) {
        mutations.forEach(function (mutation) {
          if (
            mutation.type === "attributes"
            && mutation.target.tagName === "VIDEO"
          ) {
            applyToVideo(
              mutation.target
            );
          }

          mutation.addedNodes.forEach(
            function (node) {
              if (node.nodeType === 1) {
                apply(node);
              }
            }
          );
        });
      }
    );

    observer.observe(
      document.documentElement,
      {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          "style"
        ]
      }
    );

    window.__swatchP6LoginCameraObserver =
      observer;

    console.info(
      "[P6 LOGIN] Camera orientation matched to Register."
    );
  }

  if (
    document.readyState === "loading"
  ) {
    document.addEventListener(
      "DOMContentLoaded",
      boot,
      {
        once: true
      }
    );
  } else {
    boot();
  }
})();
/* SWATCH_P6_LOGIN_CAMERA_MATCH_REGISTER_RUNTIME_END */


/* SWATCH_ORIGINAL_ICON_RUNTIME_START */
(function () {
  "use strict";

  const iconUrl = '/brand/swatch-icon-original.png?v=f96045e68f05a4e1';

  function normalize(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function findExactText(text) {
    return Array.from(
      document.querySelectorAll(
        "h1,h2,h3,h4,strong,span,div,p"
      )
    )
      .filter(function (element) {
        return normalize(element.textContent) === text;
      })
      .sort(function (left, right) {
        return left.children.length - right.children.length;
      })[0] || null;
  }

  function ancestorList(element) {
    const result = [];
    let current = element;

    while (
      current
      && current !== document.documentElement
    ) {
      result.push(current);
      current = current.parentElement;
    }

    return result;
  }

  function commonAncestor(left, right) {
    const rightSet = new Set(
      ancestorList(right)
    );

    return ancestorList(left).find(
      function (element) {
        return rightSet.has(element);
      }
    ) || null;
  }

  function resolveBrandRow(title, subtitle) {
    let current = commonAncestor(
      title,
      subtitle
    );

    if (!current) {
      return null;
    }

    for (let depth = 0; depth < 6; depth += 1) {
      const parent = current.parentElement;

      if (
        !parent
        || parent === document.body
        || parent === document.documentElement
      ) {
        break;
      }

      const text = normalize(
        parent.textContent
      );

      const hasGraphic = Boolean(
        parent.querySelector(
          "img,svg,[class*='logo'],[class*='icon']"
        )
      );

      if (
        text.includes("S-Watch")
        && text.includes("HSSE Control Room")
        && hasGraphic
        && parent.children.length <= 8
      ) {
        return parent;
      }

      if (
        text.includes("S-Watch")
        && text.includes("HSSE Control Room")
        && parent.children.length <= 6
      ) {
        current = parent;
      } else {
        break;
      }
    }

    return current;
  }

  function install() {
    if (
      document.querySelector(
        ".swatch-original-brand-row"
      )
    ) {
      return;
    }

    const title = findExactText(
      "S-Watch"
    );

    const subtitle = findExactText(
      "HSSE Control Room"
    );

    if (!title || !subtitle) {
      return;
    }

    const oldRow = resolveBrandRow(
      title,
      subtitle
    );

    if (
      !oldRow
      || !oldRow.parentElement
    ) {
      return;
    }

    const row = document.createElement(
      "div"
    );

    row.className =
      "swatch-original-brand-row";

    const image = document.createElement(
      "img"
    );

    image.src = iconUrl;
    image.alt = "Logo S-Watch";

    image.className =
      "swatch-original-brand-icon";

    image.setAttribute(
      "data-original-icon",
      "unchanged-png"
    );

    const copy = document.createElement(
      "div"
    );

    copy.className =
      "swatch-original-brand-copy";

    const newTitle = document.createElement(
      "div"
    );

    newTitle.className =
      "swatch-original-brand-title";

    newTitle.textContent =
      "S-Watch";

    const newSubtitle =
      document.createElement("div");

    newSubtitle.className =
      "swatch-original-brand-subtitle";

    newSubtitle.textContent =
      "HSSE Control Room";

    copy.appendChild(newTitle);
    copy.appendChild(newSubtitle);

    row.appendChild(image);
    row.appendChild(copy);

    oldRow.parentElement.insertBefore(
      row,
      oldRow
    );

    oldRow.classList.add(
      "swatch-old-brand-row-hidden"
    );
  }

  function boot() {
    install();

    const observer = new MutationObserver(
      function () {
        install();
      }
    );

    observer.observe(
      document.documentElement,
      {
        childList: true,
        subtree: true
      }
    );

    window.__swatchOriginalIconObserver =
      observer;
  }

  if (
    document.readyState === "loading"
  ) {
    document.addEventListener(
      "DOMContentLoaded",
      boot,
      {
        once: true
      }
    );
  } else {
    boot();
  }
})();
/* SWATCH_ORIGINAL_ICON_RUNTIME_END */