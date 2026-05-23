const authSection = document.getElementById("authSection");
const appSection = document.getElementById("appSection");
const groupTitle = document.getElementById("groupTitle");
const googleLoginButton = document.getElementById("googleLoginButton");
const logoutButton = document.getElementById("logoutButton");

const titleInput = document.getElementById("titleInput");
const noteInput = document.getElementById("noteInput");
const saveCurrentLocationButton = document.getElementById("saveCurrentLocationButton");
const startAreaDrawButton = document.getElementById("startAreaDrawButton");
const clearAreaDrawButton = document.getElementById("clearAreaDrawButton");
const saveAreaButton = document.getElementById("saveAreaButton");
const recordList = document.getElementById("recordList");
const listEmptyText = document.getElementById("listEmptyText");
const toast = document.getElementById("toast");

let supabaseClient;
let currentSession;
let currentMembership;
let map;
let drawingManager;
let activePolygon;
const markers = [];
const polygons = [];

const TABLE_MEMBERSHIP = "user_group_members";
const TABLE_RECORDS = "map_records";

async function main() {
  try {
    validateConfig();
    supabaseClient = window.supabase.createClient(
      APP_CONFIG.supabaseUrl,
      APP_CONFIG.supabaseAnonKey,
    );

    wireEvents();
    await ensureGoogleMapsLoaded(APP_CONFIG.googleMapsApiKey);
    initMap();

    const {
      data: { session },
    } = await supabaseClient.auth.getSession();

    if (!session) {
      showAuth();
      return;
    }

    await handleSignedIn(session);
  } catch (error) {
    console.error(error);
    showToast(`初期化で問題が発生しました: ${error.message || error}`);
    showAuth();
  }
}

function validateConfig() {
  if (!window.APP_CONFIG) {
    throw new Error("config.js がありません。config.example.js をコピーして作成してください。");
  }
  if (!APP_CONFIG.supabaseUrl || !APP_CONFIG.supabaseAnonKey || !APP_CONFIG.googleMapsApiKey) {
    throw new Error("config.js の設定値が不足しています。");
  }
}

function wireEvents() {
  googleLoginButton.addEventListener("click", signInWithGoogle);
  logoutButton.addEventListener("click", signOut);
  saveCurrentLocationButton.addEventListener("click", saveCurrentLocation);
  startAreaDrawButton.addEventListener("click", startAreaDrawing);
  clearAreaDrawButton.addEventListener("click", clearDrawnArea);
  saveAreaButton.addEventListener("click", saveDrawnArea);

  supabaseClient?.auth?.onAuthStateChange(async (_event, session) => {
    if (session?.user) {
      await handleSignedIn(session);
    }
  });
}

function showAuth() {
  authSection.hidden = false;
  appSection.hidden = true;
  logoutButton.hidden = true;
  groupTitle.textContent = "地図にログインしてください";
}

function showApp(groupName) {
  authSection.hidden = true;
  appSection.hidden = false;
  logoutButton.hidden = false;
  groupTitle.textContent = `${groupName}の地図`;
}

async function signInWithGoogle() {
  const redirectTo = window.location.href;
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });

  if (error) {
    showToast(`ログインに失敗しました: ${error.message}`);
  }
}

async function signOut() {
  await supabaseClient.auth.signOut();
  currentSession = null;
  currentMembership = null;
  clearMapLayers();
  renderList([]);
  showAuth();
}

async function handleSignedIn(session) {
  currentSession = session;
  const membership = await fetchMembership(session.user);

  if (!membership) {
    showAuth();
    showToast("このアカウントは利用登録されていません。管理者へ連絡してください。");
    return;
  }

  currentMembership = membership;
  showApp(membership.group_name);
  await refreshRecords();
}

async function fetchMembership(user) {
  const email = user.email?.toLowerCase();
  if (!email) {
    return null;
  }

  const { data, error } = await supabaseClient
    .from(TABLE_MEMBERSHIP)
    .select("group_id, group_name")
    .eq("email", email)
    .single();

  if (error) {
    console.error(error);
    return null;
  }

  return data;
}

function initMap() {
  map = new google.maps.Map(document.getElementById("map"), {
    center: { lat: 35.681236, lng: 139.767125 },
    zoom: 15,
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
  });

  drawingManager = new google.maps.drawing.DrawingManager({
    drawingMode: null,
    drawingControl: false,
    polygonOptions: {
      editable: true,
      draggable: false,
      fillColor: "#ff8a3d",
      fillOpacity: 0.25,
      strokeColor: "#b24a00",
      strokeWeight: 3,
      clickable: true,
    },
  });

  drawingManager.setMap(map);

  google.maps.event.addListener(drawingManager, "overlaycomplete", (event) => {
    if (event.type !== google.maps.drawing.OverlayType.POLYGON) {
      return;
    }
    if (activePolygon) {
      activePolygon.setMap(null);
    }
    activePolygon = event.overlay;
    drawingManager.setDrawingMode(null);
    saveAreaButton.disabled = false;
    clearAreaDrawButton.disabled = false;
  });
}

function startAreaDrawing() {
  if (!map) return;
  drawingManager.setDrawingMode(google.maps.drawing.OverlayType.POLYGON);
  showToast("地図上をタップして境界線を描いてください。最後の点を始点に戻すと確定します。");
}

function clearDrawnArea() {
  if (activePolygon) {
    activePolygon.setMap(null);
    activePolygon = null;
  }
  saveAreaButton.disabled = true;
  clearAreaDrawButton.disabled = true;
}

async function saveCurrentLocation() {
  if (!currentMembership) return;

  const title = titleInput.value.trim() || "現在地";
  const note = noteInput.value.trim();

  if (!navigator.geolocation) {
    showToast("このブラウザでは現在地の取得が使えません。");
    return;
  }

  saveCurrentLocationButton.disabled = true;

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      try {
        const payload = {
          group_id: currentMembership.group_id,
          type: "point",
          title,
          note,
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          created_by: currentSession.user.id,
        };

        const { error } = await supabaseClient.from(TABLE_RECORDS).insert(payload);
        if (error) throw error;

        showToast("現在地を保存しました。");
        await refreshRecords();
      } catch (error) {
        console.error(error);
        showToast(`保存できませんでした: ${error.message}`);
      } finally {
        saveCurrentLocationButton.disabled = false;
      }
    },
    (error) => {
      console.error(error);
      showToast("現在地の取得ができませんでした。位置情報の許可を確認してください。");
      saveCurrentLocationButton.disabled = false;
    },
    { enableHighAccuracy: true, timeout: 10000 },
  );
}

async function saveDrawnArea() {
  if (!activePolygon || !currentMembership) {
    showToast("先にエリアを描いてください。");
    return;
  }

  const path = activePolygon.getPath();
  const points = [];
  for (let i = 0; i < path.getLength(); i += 1) {
    const latLng = path.getAt(i);
    points.push([latLng.lng(), latLng.lat()]);
  }

  if (points.length < 3) {
    showToast("エリアは3点以上で描いてください。");
    return;
  }

  const title = titleInput.value.trim() || "エリア";
  const note = noteInput.value.trim();

  const closedRing = [...points, points[0]];
  const geojson = {
    type: "Polygon",
    coordinates: [closedRing],
  };

  saveAreaButton.disabled = true;

  try {
    const { error } = await supabaseClient.from(TABLE_RECORDS).insert({
      group_id: currentMembership.group_id,
      type: "polygon",
      title,
      note,
      polygon_geojson: geojson,
      created_by: currentSession.user.id,
    });
    if (error) throw error;

    showToast("エリアを保存しました。");
    clearDrawnArea();
    await refreshRecords();
  } catch (error) {
    console.error(error);
    showToast(`保存できませんでした: ${error.message}`);
    saveAreaButton.disabled = false;
  }
}

async function refreshRecords() {
  if (!currentMembership) return;

  const { data, error } = await supabaseClient
    .from(TABLE_RECORDS)
    .select("id, type, title, note, lat, lng, polygon_geojson, created_at")
    .eq("group_id", currentMembership.group_id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    showToast("記録の読み込みに失敗しました。");
    return;
  }

  drawRecords(data || []);
  renderList(data || []);
}

function drawRecords(records) {
  clearMapLayers();
  if (!records.length) return;

  const bounds = new google.maps.LatLngBounds();

  records.forEach((record) => {
    if (record.type === "point" && Number.isFinite(record.lat) && Number.isFinite(record.lng)) {
      const marker = new google.maps.Marker({
        map,
        position: { lat: record.lat, lng: record.lng },
        title: record.title || "記録地点",
      });
      markers.push(marker);
      bounds.extend(marker.getPosition());
      return;
    }

    if (record.type === "polygon" && record.polygon_geojson?.coordinates?.[0]) {
      const coords = record.polygon_geojson.coordinates[0].map(([lng, lat]) => ({ lat, lng }));
      const polygon = new google.maps.Polygon({
        map,
        paths: coords,
        fillColor: "#2f9f7a",
        fillOpacity: 0.22,
        strokeColor: "#0b6b4f",
        strokeWeight: 3,
      });
      polygons.push(polygon);
      coords.forEach((c) => bounds.extend(c));
    }
  });

  if (!bounds.isEmpty()) {
    map.fitBounds(bounds);
  }
}

function clearMapLayers() {
  markers.forEach((marker) => marker.setMap(null));
  polygons.forEach((polygon) => polygon.setMap(null));
  markers.length = 0;
  polygons.length = 0;
  clearDrawnArea();
}

function renderList(records) {
  recordList.innerHTML = "";

  if (!records.length) {
    listEmptyText.hidden = false;
    return;
  }

  listEmptyText.hidden = true;

  records.forEach((record) => {
    const li = document.createElement("li");

    const title = document.createElement("div");
    title.className = "record-title";
    title.textContent = `${record.type === "point" ? "地点" : "エリア"}: ${record.title || "無題"}`;

    const meta = document.createElement("div");
    meta.className = "record-meta";
    const created = new Date(record.created_at).toLocaleString("ja-JP");
    meta.textContent = `登録日時: ${created}`;

    li.appendChild(title);
    li.appendChild(meta);

    if (record.note) {
      const note = document.createElement("div");
      note.className = "record-note";
      note.textContent = `メモ: ${record.note}`;
      li.appendChild(note);
    }

    recordList.appendChild(li);
  });
}

let toastTimer;
function showToast(message) {
  toast.hidden = false;
  toast.textContent = message;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 3800);
}

function ensureGoogleMapsLoaded(apiKey) {
  return new Promise((resolve, reject) => {
    if (window.google?.maps) {
      resolve();
      return;
    }

    const callbackName = "onGoogleMapsLoaded";
    window[callbackName] = () => {
      resolve();
      delete window[callbackName];
    };

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=drawing&callback=${callbackName}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => reject(new Error("Google Maps API の読み込みに失敗しました。"));
    document.head.appendChild(script);
  });
}

main();
