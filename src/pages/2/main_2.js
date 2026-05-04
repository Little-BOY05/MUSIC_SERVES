import { useState, useRef, useEffect, useCallback } from "react";
import styles from "./second_page.module.scss";
import { useLocation, useNavigate } from "react-router-dom";

const API = "/api";

function normalizeTrack(track) {
  return {
    ...track,
    name:     track.name     || track.title     || "Без названия",
    artist:   track.artist   || track.uploader  || "Неизвестный исполнитель",
    image:    track.image    || track.thumbnail  || track.thumbnail_url || "",
    albumId:  track.albumId  ?? track.album_id  ?? null,
    artistId: track.artistId ?? track.artist_id ?? null,
    ytId:     track.ytId     || track.youtube_id || (track.url?.includes("youtube.com") ? track.id : null),
    path:     track.path     || null,
    duration: track.duration || 0,
    progress: 0,
    length:   0,
  };
}

export default function Main({ playlists = [], setPlaylists, selectedPlaylistId }) {
  const location = useLocation();
  const navigate = useNavigate();
  const audioRef = useRef(null);

  const [currentSong,   setCurrentSong]   = useState(null);
  const [audioSrc,      setAudioSrc]      = useState("");
  const [isplay,        setIsplay]        = useState(false);
  const [currentTime,   setCurrentTime]   = useState(0);
  const [duration,      setDuration]      = useState(0);
  const [isRepeat,      setIsRepeat]      = useState(false);
  const [isRandom,      setIsRandom]      = useState(false);
  const [liked,         setLiked]         = useState(false);
  const [loadingStream, setLoadingStream] = useState(false);

  const [isOpen,              setIsOpen]              = useState(false);
  const [isopenLeft,          setIsopenLeft]          = useState(false);
  const [isopenLeftmorehoriz, setIsopenLeftmorehoriz] = useState(true);
  const [showAddMenu,         setShowAddMenu]         = useState(false);
  const [playlistSearch,      setPlaylistSearch]      = useState("");
  const [selectedPlaylist,    setSelectedPlaylist]    = useState(null);
  const [cacheCount,          setCacheCount]          = useState(0);

  const userId = localStorage.getItem("userId");

  // ─── плейлисты ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!userId) return;
    fetch(`${API}/users/${userId}/playlists`)
      .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then((data) => setPlaylists(Array.isArray(data) ? data : []))
      .catch((err) => { console.error("Ошибка загрузки плейлистов:", err); setPlaylists([]); });
  }, [userId, setPlaylists]);

  useEffect(() => {
    if (!selectedPlaylistId) return;
    const pl = playlists.find((p) => p.id === selectedPlaylistId);
    if (!pl) return;
    fetch(`${API}/playlists/${pl.id}/tracks`)
      .then((res) => res.json())
      .then((tracks) => setSelectedPlaylist({ ...pl, tracks: Array.isArray(tracks) ? tracks : [] }))
      .catch((err) => console.error("Ошибка загрузки треков:", err));
  }, [selectedPlaylistId, playlists]);

  // ─── SW кеш ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.ready.then((reg) => {
      reg.active?.postMessage({ type: "GET_CACHE_SIZE" });
    });
    const handler = (e) => { if (e.data?.type === "CACHE_SIZE") setCacheCount(e.data.count); };
    navigator.serviceWorker.addEventListener("message", handler);
    return () => navigator.serviceWorker.removeEventListener("message", handler);
  }, []);

  // ─── получение прямого URL ───────────────────────────────────────────
const resolveAudioSrc = useCallback((song) => {
    if (!song) return;
    if (song.path && !song.ytId) {
        setAudioSrc(song.path);
        return;
    }
    if (song.ytId) {
        setLoadingStream(true);
        setAudioSrc(`${API}/stream?id=${song.ytId}`);
    } else {
        console.warn("нет ни path ни ytId, song:", song);
    }
}, []);

  // ─── запуск трека ────────────────────────────────────────────────────
  const playSong = useCallback(async (track) => {
    const normalized = normalizeTrack(track);
    setCurrentSong(normalized);
    setIsplay(true);
    setCurrentTime(0);
    setDuration(normalized.duration || 0);
    setLiked(false);
    resolveAudioSrc(normalized);
  }, [resolveAudioSrc]);

  // ─── трек пришёл с 3-й страницы ──────────────────────────────────────
  useEffect(() => {
    const passedTrack = location.state?.track;
    if (passedTrack) playSong(passedTrack);
  }, [location]);

  // ─── воспроизведение когда src готов ─────────────────────────────────
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioSrc) return;
    audio.src = audioSrc;
    audio.load();
    const handleCanPlay = () => {
      setLoadingStream(false);
      if (isplay) audio.play().catch((e) => console.warn("play():", e));
    };
    audio.addEventListener("canplay", handleCanPlay);
    return () => audio.removeEventListener("canplay", handleCanPlay);
  }, [audioSrc]);

  // ─── прогресс ────────────────────────────────────────────────────────
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => {
      const dur = audio.duration || 0;
      const cur = audio.currentTime;
      setCurrentTime(cur);
      setDuration(dur);
      setCurrentSong((prev) =>
        prev ? { ...prev, progress: dur ? (cur / dur) * 100 : 0, length: dur } : prev
      );
    };
    const onMeta = () => setDuration(audio.duration || 0);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onMeta);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onMeta);
    };
  }, []);

  // ─── конец трека ─────────────────────────────────────────────────────
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onEnded = () => {
      if (isRepeat) { audio.currentTime = 0; audio.play().catch(() => {}); }
      else skipNext();
    };
    audio.addEventListener("ended", onEnded);
    return () => audio.removeEventListener("ended", onEnded);
  }, [isRepeat, currentSong]);

  // ─── навигация по плейлисту ──────────────────────────────────────────
  const findPos = (song) => {
    if (!selectedPlaylist?.tracks || !song) return null;
    const idx = selectedPlaylist.tracks.findIndex((t) => t.id === song.id);
    return idx !== -1 ? idx : null;
  };

  const skipNext = () => {
    setLiked(false);
    if (!selectedPlaylist?.tracks?.length) return;
    if (isRandom) {
      let next;
      do { next = selectedPlaylist.tracks[Math.floor(Math.random() * selectedPlaylist.tracks.length)]; }
      while (next.id === currentSong?.id && selectedPlaylist.tracks.length > 1);
      playSong(next); return;
    }
    const pos = findPos(currentSong);
    if (pos === null) return;
    playSong(selectedPlaylist.tracks[(pos + 1) % selectedPlaylist.tracks.length]);
  };

  const skipBack = () => {
    setLiked(false);
    if (!selectedPlaylist?.tracks?.length) return;
    const pos = findPos(currentSong);
    if (pos === null) return;
    playSong(selectedPlaylist.tracks[(pos - 1 + selectedPlaylist.tracks.length) % selectedPlaylist.tracks.length]);
  };

  const playpauseTrack = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isplay) { audio.pause(); setIsplay(false); }
    else { audio.play().catch(() => {}); setIsplay(true); }
  };

  const changeSeekBar = (e) => {
    const pct = Number(e.target.value);
    if (audioRef.current) audioRef.current.currentTime = (pct / 100) * duration;
    setCurrentSong((prev) => prev ? { ...prev, progress: pct } : prev);
  };

  const addTrackToPlaylist = async (playlistId, track) => {
    try {
      await fetch(`${API}/playlist_tracks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playlist_id: playlistId, track_id: track.id }),
      });
      setPlaylists((prev) =>
        (Array.isArray(prev) ? prev : []).map((pl) =>
          pl.id === playlistId ? { ...pl, tracks: [...(pl.tracks || []), track] } : pl
        )
      );
    } catch (err) { console.error("Ошибка добавления трека:", err); }
    setShowAddMenu(false);
  };

  const toggleFavorite = async () => {
    setLiked((prev) => !prev);
    if (!currentSong?.id) return;
    try {
      let fav = (Array.isArray(playlists) ? playlists : []).find((p) => p.name === "Понравившиеся");
      if (!fav) {
        const uid = Number(localStorage.getItem("userId"));
        if (!uid) return;
        const resp = await fetch(`${API}/playlists`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: uid, name: "Понравившиеся", description: "Автоматический плейлист" }),
        });
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data?.id) return;
        fav = { id: data.id, name: "Понравившиеся", tracks: [] };
        setPlaylists((prev) => [...(Array.isArray(prev) ? prev : []), fav]);
      }
      if ((fav.tracks || []).some((t) => t.id === currentSong.id)) return;
      await fetch(`${API}/playlist_tracks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playlist_id: fav.id, track_id: currentSong.id }),
      }).catch(() => {});
      setPlaylists((prev) =>
        (Array.isArray(prev) ? prev : []).map((pl) =>
          pl.id === fav.id ? { ...pl, tracks: [...(pl.tracks || []), currentSong] } : pl
        )
      );
    } catch (err) { console.error("Ошибка избранного:", err); }
  };

  const clearSwCache = () => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.ready.then((reg) => {
      reg.active?.postMessage({ type: "CLEAR_CACHE" });
      setCacheCount(0);
    });
  };

  const fmt = (t) => {
    if (!t || isNaN(t) || !isFinite(t)) return "0:00";
    return `${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, "0")}`;
  };

  const matchesSearch = (track) =>
    track.name?.toLowerCase().includes(playlistSearch.toLowerCase()) ||
    track.artist?.toLowerCase().includes(playlistSearch.toLowerCase());

  return (
    <section className={styles.main}>
      <div className={styles.container}>
        <div className={styles.upper}>
          <div className={styles.left_menu}>
            {isopenLeftmorehoriz && (
              <span className="material-symbols-outlined"
                onClick={() => { setIsopenLeft(true); setIsopenLeftmorehoriz(false); }}>
                more_horiz
              </span>
            )}
            {isopenLeft && (
              <div className={styles.open_left_menu}>
                <button className={styles.plus}
                  onClick={() => { setIsopenLeft(false); setIsopenLeftmorehoriz(true); }}>✖</button>
                <button className={styles.Repeat_btn} onClick={() => setShowAddMenu(!showAddMenu)}>
                  Добавить в плейлист
                </button>
                {showAddMenu && (
                  <div className={styles.playlist_dropdown}>
                    {(Array.isArray(playlists) ? playlists : []).map((pl) => (
                      <div key={pl.id} className={styles.Playlist}
                        onClick={() => addTrackToPlaylist(pl.id, currentSong)}>
                        {pl.name}
                      </div>
                    ))}
                  </div>
                )}
                {currentSong?.artistId && (
                  <button className={styles.Repeat_btn}
                    onClick={() => navigate("/third", { state: { artistId: currentSong.artistId } })}>
                    Открыть исполнителя
                  </button>
                )}
                {currentSong?.artistId && currentSong?.albumId && (
                  <button className={styles.Repeat_btn}
                    onClick={() => navigate("/third", { state: { artistId: currentSong.artistId, albumId: currentSong.albumId } })}>
                    Открыть альбом
                  </button>
                )}
                <button className={styles.Repeat_btn} onClick={() => setIsRepeat(!isRepeat)}>
                  {isRepeat ? "✓ Зациклено" : "Зациклить трек"}
                </button>
                <div className={styles.cacheInfo}>
                  <div className={styles.cacheLabel}>Кеш: {cacheCount} треков</div>
                  <button className={styles.Repeat_btn} onClick={clearSwCache}>Очистить кеш</button>
                </div>
              </div>
            )}
          </div>
          <a href="#" className={styles.Playlistsets}
            onClick={(e) => { e.preventDefault(); setIsOpen(!isOpen); }}>
            <span className="material-symbols-outlined">menu</span>
          </a>
        </div>

        <div className={styles.diskContainer}>
          <div className={`${styles.disk} ${isplay && !loadingStream ? styles.spin : ""}`}>
            <img src={currentSong?.image || "./images/default_cover.png"}
              alt={currentSong?.name || "Нет трека"} className={styles.diskCover} />
          </div>
        </div>

        <div className={styles.bottomSection}>
          <audio ref={audioRef} />
          <div className={styles.info}>
            <div className={styles.trackName}>
              {currentSong?.name || "Нет трека"}
              {loadingStream && <span className={styles.loadingDot}> ...</span>}
            </div>
            <div className={styles.trackArtist}>
              {currentSong?.artist || "Неизвестный исполнитель"}
            </div>
          </div>
          <div className={styles.timer}>
            <div className={styles.time}>{fmt(currentTime)}</div>
            <input type="range" min="0" max="100"
              value={currentSong?.progress || 0}
              className={styles.seekSlider} onChange={changeSeekBar}
              style={{ background: `linear-gradient(to right, rgb(54,206,42) ${currentSong?.progress || 0}%, rgba(255,255,255,0.15) ${currentSong?.progress || 0}%)` }}
            />
            <div className={styles.duration}>{fmt(duration)}</div>
          </div>
          <div className={styles.controls}>
            <div className={styles.repeat} onClick={() => setIsRandom(!isRandom)}>
              <span className="material-symbols-outlined"
                style={{ color: isRandom ? "rgb(54,206,42)" : "rgba(255,255,255,0.7)" }}>shuffle</span>
            </div>
            <div className={styles.prevTrack} onClick={skipBack}>
              <span className="material-symbols-outlined">skip_previous</span>
            </div>
            <div className={styles.playpauseTrack} onClick={playpauseTrack}>
              <span className={`material-symbols-outlined ${loadingStream ? styles.hourglassAnim : ""}`}>
                {loadingStream ? "hourglass_top" : isplay ? "pause" : "play_arrow"}
              </span>
            </div>
            <div className={styles.nextTrack} onClick={skipNext}>
              <span className="material-symbols-outlined">skip_next</span>
            </div>
            <div className={styles.heart} onClick={toggleFavorite}>
              <span className="material-symbols-outlined"
                style={{ color: liked ? "rgb(54,206,42)" : "rgba(255,255,255,0.7)" }}>favorite</span>
            </div>
          </div>
        </div>
      </div>

      {isOpen && (
        <div className={styles.lovedMusicOverlay} onClick={() => setIsOpen(false)}>
          <div className={styles.lovedMusic} onClick={(e) => e.stopPropagation()}>
            <button className={styles.closeModalBtn} onClick={() => setIsOpen(false)}>✖</button>
            <input type="text" placeholder="Поиск по плейлисту..."
              className={styles.searchInput} value={playlistSearch}
              onChange={(e) => setPlaylistSearch(e.target.value)} />
            {selectedPlaylist?.tracks ? (
              <div className={styles.playlistContent}>
                <h3>{selectedPlaylist.name}</h3>
                {selectedPlaylist.tracks.length > 0 ? (
                  <ul>
                    {selectedPlaylist.tracks.map((track, i) => (
                      <li key={i} onClick={() => playSong(track)}
                        className={`${styles.trackItem} ${playlistSearch && matchesSearch(track) ? styles.highlight : ""}`}>
                        {track.name} — {track.artist}
                      </li>
                    ))}
                  </ul>
                ) : <p>В этом плейлисте пока нет треков</p>}
              </div>
            ) : <p className={styles.emptyHint}>Выберите плейлист в меню</p>}
          </div>
        </div>
      )}
    </section>
  );
}