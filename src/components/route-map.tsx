import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Colors, Radius } from '@/constants/theme';

import { ATTRIBUTION, CENTER, CLUSTER_OPTIONS, CLUSTER_SIZE, clusterHtml, LINE, PIN, pinHtml, TILE_URL } from './map-style';
import type { MapMarker, RouteMapProps } from './route-map.types';

export type { MapMarker, MapPath } from './route-map.types';

/** ブラウザ版（package.json の leaflet）と同じ版 */
const LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist';
/** 近くの印をまとめる部品（package.json の leaflet.markercluster と同じ版） */
const CLUSTER = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist';

/**
 * 地図（スマホ）：WebView の中で、ブラウザ版と同じ Leaflet ＋ 地理院タイルを出す。
 * 地図の部品を新しく入れずに済み、見た目もブラウザ版とそろう。地図を見るにはネットにつながっている必要がある。
 */
/** 地図のページに渡す印の形 */
const pinData = (m: MapMarker) => ({ id: m.id, lat: m.lat, lng: m.lng, title: m.title, detail: m.detail ?? '', html: pinHtml(m.kind), size: PIN[m.kind].size });

export function RouteMap({ paths = [], markers = [], height = 260, label, pick, onViewChange, layerMarkers, onSelectMarker, focus, popup }: RouteMapProps) {
  const webRef = useRef<ComponentRef<typeof WebView>>(null);
  // 見えている範囲に合わせた印（充電スポット）は、ページを作り直さずに入れ替える
  const liveJson = useMemo(() => JSON.stringify((layerMarkers ?? []).map(pinData)).replace(/</g, '\\u003c'), [layerMarkers]);
  const liveRef = useRef(liveJson);
  const pushLive = useCallback(() => {
    webRef.current?.injectJavaScript(`window.__setLive && window.__setLive(${liveRef.current});true;`);
  }, []);
  useEffect(() => {
    liveRef.current = liveJson;
    pushLive();
  }, [liveJson, pushLive]);
  // 今いる場所に合わせる。ページを読み込み直したときは、もう一度渡す
  const focusRef = useRef<string | null>(null);
  const focusSent = useRef(false);
  const pushFocus = useCallback(() => {
    if (!focusRef.current || focusSent.current) return;
    focusSent.current = true;
    webRef.current?.injectJavaScript(`window.__focus && window.__focus(${focusRef.current});true;`);
  }, []);
  useEffect(() => {
    focusRef.current =
      focus != null ? JSON.stringify({ lat: focus.lat, lng: focus.lng, html: pinHtml('here'), size: PIN.here.size }).replace(/</g, '\\u003c') : null;
    focusSent.current = false;
    pushFocus();
  }, [focus, pushFocus]);
  // 吹き出し（施設名と Googleマップのリンク）。ページを読み込み直したときは、もう一度渡す
  const popupRef = useRef<string>('null');
  const pushPopup = useCallback(() => {
    webRef.current?.injectJavaScript(`window.__popup && window.__popup(${popupRef.current});true;`);
  }, []);
  useEffect(() => {
    popupRef.current = JSON.stringify(popup ?? null).replace(/</g, '\\u003c');
    pushPopup();
  }, [popup, pushPopup]);
  const pickEnabled = pick != null;
  // はじめの場所は最初の1回だけ使う（選び直しても地図を読み込み直さない）
  const [pickStart] = useState(() => pick?.initial ?? null);
  const html = useMemo(() => {
    const data = {
      paths: paths.map((p) => ({ latlngs: p.points.map((q) => [q.lat, q.lng]), style: LINE[p.kind] })),
      markers: markers.map((m) => ({ ...pinData(m), fit: m.kind === 'home' || m.kind === 'stop' || paths.length === 0 })),
      // 地図を押して場所を選ぶとき：はじめの場所（なければ null）と、家の印
      pick: pickEnabled ? { initial: pickStart ? [pickStart.lat, pickStart.lng] : null, html: pinHtml('home'), size: PIN.home.size } : null,
    };
    return buildHtml(data);
  }, [paths, markers, pickEnabled, pickStart]);
  // 新しいページには、今いる場所をもう一度渡す（ページから範囲の知らせが来たときに渡す）
  useEffect(() => {
    focusSent.current = false;
  }, [html]);
  // 中身が同じなら同じものを渡す（地図を読み込み直さない）
  const source = useMemo(() => ({ html }), [html]);

  return (
    <View style={[styles.box, { height }]} accessible accessibilityLabel={label}>
      <WebView
        ref={webRef}
        originWhitelist={['*']}
        source={source}
        style={styles.web}
        scrollEnabled={false}
        // 地図を押して選んだ場所を受け取る
        onMessage={(e) => {
          try {
            const msg = JSON.parse(e.nativeEvent.data) as {
              type?: string;
              lat?: number;
              lng?: number;
              id?: string;
              view?: { south: number; west: number; north: number; east: number; zoom: number };
            };
            if (msg.type === 'view' && msg.view) {
              onViewChange?.(msg.view);
              pushLive();
              pushFocus();
            }
            if (msg.type === 'ready') pushPopup();
            if (msg.type === 'select' && typeof msg.id === 'string') onSelectMarker?.(msg.id);
            if (msg.type === 'pick' && typeof msg.lat === 'number' && typeof msg.lng === 'number') pick?.onPick({ lat: msg.lat, lng: msg.lng });
          } catch {
            // 地図からの知らせでなければ何もしない
          }
        }}
        // 出典のリンクなどは、地図の中ではなく Safari で開く
        onShouldStartLoadWithRequest={(req) => {
          if (req.navigationType === 'click') {
            void Linking.openURL(req.url);
            return false;
          }
          return true;
        }}
      />
    </View>
  );
}

/** 地図のページ。データは JSON にして埋め込む（「</script>」で途切れないように < を逃がす） */
function buildHtml(data: unknown): string {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="${LEAFLET}/leaflet.css">
<link rel="stylesheet" href="${CLUSTER}/MarkerCluster.css">
<style>html,body,#map{margin:0;height:100%;background:${Colors.bg}}</style>
</head><body>
<div id="map"></div>
<script src="${LEAFLET}/leaflet.js"></script>
<script src="${CLUSTER}/leaflet.markercluster.js"></script>
<script>
(function () {
  var data = ${json};
  var map = L.map('map', { center: ${JSON.stringify(CENTER)}, zoom: 12 });
  L.tileLayer(${JSON.stringify(TILE_URL)}, { attribution: ${JSON.stringify(ATTRIBUTION)}, maxZoom: 18, minZoom: 5 }).addTo(map);
  var bounds = [];
  data.paths.forEach(function (p) {
    bounds = bounds.concat(p.latlngs);
    L.polyline(p.latlngs, { color: p.style.color, weight: p.style.weight, dashArray: p.style.dashArray, opacity: 0.85 }).addTo(map);
  });
  function post(o) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
  function marker(m, noPopup) {
    var icon = L.divIcon({ className: '', iconSize: [m.size, m.size], iconAnchor: [m.size / 2, m.size / 2], html: m.html });
    var popup = document.createElement('div');
    var t = document.createElement('strong');
    t.textContent = m.title;
    popup.appendChild(t);
    if (m.detail) {
      var d = document.createElement('div');
      d.textContent = m.detail;
      d.style.marginTop = '4px';
      popup.appendChild(d);
    }
    var mk = L.marker([m.lat, m.lng], { icon: icon, title: m.title });
    return noPopup ? mk : mk.bindPopup(popup);
  }
  data.markers.forEach(function (m) {
    marker(m).addTo(map);
    if (m.fit) bounds.push([m.lat, m.lng]);
  });
  // 見えている範囲に合わせて入れ替える印（アプリから渡される）
  // 近くの印は数字の丸にまとめる（押すと拡大して広がる）
  var clusterHtml = ${JSON.stringify(clusterHtml('{n}'))};
  var live = L.markerClusterGroup(Object.assign(${JSON.stringify(CLUSTER_OPTIONS)}, {
    iconCreateFunction: function (c) {
      return L.divIcon({ className: '', iconSize: [${CLUSTER_SIZE}, ${CLUSTER_SIZE}], html: clusterHtml.replace('{n}', String(c.getChildCount())) });
    },
  })).addTo(map);
  window.__setLive = function (list) {
    live.clearLayers();
    live.addLayers(list.map(function (m) {
      return marker(m, true).on('click', function () { post({ type: 'select', id: m.id }); });
    }));
  };
  function report() {
    var b = map.getBounds();
    post({ type: 'view', view: { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast(), zoom: map.getZoom() } });
  }
  // 今いる場所（アプリから渡される）
  var here = null;
  window.__focus = function (f) {
    if (here) here.remove();
    var hicon = L.divIcon({ className: '', iconSize: [f.size, f.size], iconAnchor: [f.size / 2, f.size / 2], html: f.html });
    here = L.marker([f.lat, f.lng], { icon: hicon, title: '今いる場所' }).addTo(map);
    map.setView([f.lat, f.lng], 14);
  };
  // 吹き出し（アプリから渡される）。リンクを押すと、アプリが Googleマップを開く
  var pop = null;
  window.__popup = function (p) {
    if (pop) { map.closePopup(pop); pop = null; }
    if (!p) return;
    var box = document.createElement('div');
    var t = document.createElement('strong');
    t.textContent = p.title;
    box.appendChild(t);
    var a = document.createElement('a');
    a.href = p.url;
    a.textContent = p.linkLabel;
    a.style.display = 'block';
    a.style.marginTop = '6px';
    a.style.fontWeight = '700';
    a.style.color = ${JSON.stringify(Colors.ev)};
    box.appendChild(a);
    var ll = L.latLng(p.lat, p.lng);
    if (!map.getBounds().contains(ll)) map.setView(ll, Math.max(map.getZoom(), 14));
    pop = L.popup({ autoPan: true, offset: [0, -12] }).setLatLng(ll).setContent(box).openOn(map);
  };
  map.on('moveend', report);
  if (bounds.length === 1) map.setView(bounds[0], 14);
  else if (bounds.length > 1) map.fitBounds(L.latLngBounds(bounds), { padding: [24, 24], maxZoom: 15 });
  report();
  post({ type: 'ready' });
  // 地図を押して場所を選ぶ：押した所に家の印を置き、アプリに場所を知らせる
  if (data.pick) {
    var picon = L.divIcon({ className: '', iconSize: [data.pick.size, data.pick.size], iconAnchor: [data.pick.size / 2, data.pick.size / 2], html: data.pick.html });
    var pm = data.pick.initial ? L.marker(data.pick.initial, { icon: picon }).addTo(map) : null;
    if (data.pick.initial) map.setView(data.pick.initial, 16);
    map.on('click', function (e) {
      if (pm) pm.setLatLng(e.latlng); else pm = L.marker(e.latlng, { icon: picon }).addTo(map);
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'pick', lat: e.latlng.lat, lng: e.latlng.lng }));
    });
  }
})();
</script>
</body></html>`;
}

const styles = StyleSheet.create({
  box: {
    borderRadius: Radius.md,
    overflow: 'hidden',
    backgroundColor: Colors.bg,
  },
  web: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
});
