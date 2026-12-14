import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';

import type * as Leaflet from 'leaflet';
import { useEffect, useRef, useState } from 'react';

import { Colors, Radius } from '@/constants/theme';

import { ATTRIBUTION, CENTER, CLUSTER_OPTIONS, CLUSTER_SIZE, clusterHtml, LINE, PIN, pinHtml, TILE_URL } from './map-style';
import type { MapMarker, MapPath, MapView, RouteMapProps } from './route-map.types';

export type { MapMarker, MapPath } from './route-map.types';

type Refs = {
  L: typeof Leaflet;
  map: Leaflet.Map;
  layer: Leaflet.LayerGroup;
  /** 見えている範囲に合わせて入れ替える印 */
  live: Leaflet.MarkerClusterGroup;
};

function markerOf(L: typeof Leaflet, mk: MapMarker, withPopup = true) {
  const pin = PIN[mk.kind];
  const icon = L.divIcon({
    className: '',
    iconSize: [pin.size, pin.size],
    iconAnchor: [pin.size / 2, pin.size / 2],
    html: pinHtml(mk.kind),
  });
  const popup = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = mk.title;
  popup.appendChild(title);
  if (mk.detail) {
    const d = document.createElement('div');
    d.textContent = mk.detail;
    d.style.marginTop = '4px';
    popup.appendChild(d);
  }
  const marker = L.marker([mk.lat, mk.lng], { icon, title: mk.title, keyboard: true });
  return withPopup ? marker.bindPopup(popup) : marker;
}

const viewOf = (m: Leaflet.Map): MapView => {
  const b = m.getBounds();
  return { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast(), zoom: m.getZoom() };
};

/** 道と印を描き直す。fitKey が前と違えば、表示の範囲も合わせる */
function drawLayers(
  r: Refs,
  paths: MapPath[],
  markers: MapMarker[],
  fitKey: string | undefined,
  lastFit: { current: string | undefined },
) {
  const { L, map: m, layer: g } = r;
  g.clearLayers();
  const bounds: [number, number][] = [];
  for (const p of paths) {
    const latlngs = p.points.map((q) => [q.lat, q.lng] as [number, number]);
    bounds.push(...latlngs);
    L.polyline(latlngs, { ...LINE[p.kind], opacity: 0.85 }).addTo(g);
  }
  for (const mk of markers) {
    markerOf(L, mk).addTo(g);
    if (mk.kind === 'home' || mk.kind === 'stop' || paths.length === 0) bounds.push([mk.lat, mk.lng]);
  }
  if (lastFit.current !== fitKey && bounds.length) {
    lastFit.current = fitKey;
    if (bounds.length === 1) m.setView(bounds[0], 14);
    else m.fitBounds(L.latLngBounds(bounds), { padding: [24, 24], maxZoom: 15 });
  }
}

/** 地図（ブラウザ）：Leaflet ＋ 地理院タイル */
export function RouteMap({
  paths = [],
  markers = [],
  height = 260,
  fitKey,
  label,
  pick,
  onViewChange,
  layerMarkers,
  onSelectMarker,
  focus,
  popup,
}: RouteMapProps) {
  const el = useRef<HTMLDivElement | null>(null);
  const [refs, setRefs] = useState<Refs | null>(null);
  const lastFit = useRef<string | undefined>(undefined);
  const viewRef = useRef(onViewChange);
  const selectRef = useRef(onSelectMarker);
  useEffect(() => {
    viewRef.current = onViewChange;
    selectRef.current = onSelectMarker;
  });

  // 地図を作る（ブラウザでだけ。Leaflet はサーバーで読み込めない）
  useEffect(() => {
    let cancelled = false;
    let made: Leaflet.Map | null = null;
    void import('leaflet').then(async (mod) => {
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      // まとめる部品は、全体の L に足される
      (globalThis as unknown as { L: typeof Leaflet }).L = L;
      await import('leaflet.markercluster');
      if (cancelled || !el.current) return;
      made = L.map(el.current, { center: CENTER, zoom: 12, scrollWheelZoom: false });
      L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 18, minZoom: 5 }).addTo(made);
      const m = made;
      // 動かす・拡大するたびに、見えている範囲を知らせる
      m.on('moveend', () => viewRef.current?.(viewOf(m)));
      setRefs({ L, map: m, layer: L.layerGroup().addTo(m), live: L.markerClusterGroup({
          ...CLUSTER_OPTIONS,
          iconCreateFunction: (c) =>
            L.divIcon({ className: '', iconSize: [CLUSTER_SIZE, CLUSTER_SIZE], html: clusterHtml(c.getChildCount()) }),
        }).addTo(m),
      });
      viewRef.current?.(viewOf(m));
    });
    return () => {
      cancelled = true;
      made?.remove();
    };
  }, []);

  // 道と印を描き直す
  useEffect(() => {
    if (refs) drawLayers(refs, paths, markers, fitKey, lastFit);
  }, [refs, paths, markers, fitKey]);

  // 見えている範囲に合わせた印（充電スポット）を入れ替える
  useEffect(() => {
    if (!refs) return;
    refs.live.clearLayers();
    refs.live.addLayers((layerMarkers ?? []).map((mk) => markerOf(refs.L, mk, false).on('click', () => selectRef.current?.(mk.id))));
  }, [refs, layerMarkers]);

  // 今いる場所に合わせる（key が変わったときだけ）
  const focusLat = focus?.lat;
  const focusLng = focus?.lng;
  const focusKey = focus?.key;
  useEffect(() => {
    if (!refs || focusLat == null || focusLng == null) return;
    const { L, map: m } = refs;
    const here = markerOf(L, { id: 'here', kind: 'here', lat: focusLat, lng: focusLng, title: '今いる場所' }).addTo(m);
    m.setView([focusLat, focusLng], 14);
    return () => {
      here.remove();
    };
  }, [refs, focusLat, focusLng, focusKey]);

  // 吹き出し（施設名と Googleマップのリンク）。見えていなければ、そこへ動かす
  useEffect(() => {
    if (!refs || !popup) return;
    const { L, map: m } = refs;
    const box = document.createElement('div');
    const t = document.createElement('strong');
    t.textContent = popup.title;
    box.appendChild(t);
    const a = document.createElement('a');
    a.href = popup.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = popup.linkLabel;
    a.style.display = 'block';
    a.style.marginTop = '6px';
    a.style.fontWeight = '700';
    a.style.color = Colors.ev;
    box.appendChild(a);
    const ll = L.latLng(popup.lat, popup.lng);
    if (!m.getBounds().contains(ll)) m.setView(ll, Math.max(m.getZoom(), 14));
    const p = L.popup({ autoPan: true, offset: [0, -12] }).setLatLng(ll).setContent(box).openOn(m);
    return () => {
      m.closePopup(p);
    };
  }, [refs, popup]);

  // 地図を押して場所を選ぶ：押した所に家の印を置き、場所を知らせる
  const pickRef = useRef(pick);
  useEffect(() => {
    pickRef.current = pick;
  });
  const hasPick = pick != null;
  const initialLat = pick?.initial?.lat;
  const initialLng = pick?.initial?.lng;
  useEffect(() => {
    if (!refs || !hasPick) return;
    const { L, map: m } = refs;
    const size = PIN.home.size;
    const icon = L.divIcon({ className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2], html: pinHtml('home') });
    let marker: Leaflet.Marker | null =
      initialLat != null && initialLng != null ? L.marker([initialLat, initialLng], { icon, keyboard: false }).addTo(m) : null;
    if (marker && initialLat != null && initialLng != null) m.setView([initialLat, initialLng], 16);
    const onClick = (e: Leaflet.LeafletMouseEvent) => {
      if (marker) marker.setLatLng(e.latlng);
      else marker = L.marker(e.latlng, { icon, keyboard: false }).addTo(m);
      pickRef.current?.onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
    };
    m.on('click', onClick);
    return () => {
      m.off('click', onClick);
      marker?.remove();
    };
  }, [refs, hasPick, initialLat, initialLng]);

  return (
    <div
      ref={el}
      role="region"
      aria-label={label}
      style={{ height, width: '100%', borderRadius: Radius.md, overflow: 'hidden', background: Colors.bg, zIndex: 0 }}
    />
  );
}
