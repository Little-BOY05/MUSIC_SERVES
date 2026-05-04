import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import styles from "./third_page.module.scss";

const API = "/api";

export default function Main() {
  const location = useLocation();
  const navigate = useNavigate();

  const [activeSection,    setActiveSection]    = useState("artist");
  const [selectedArtistId, setSelectedArtistId] = useState(null);
  const [selectedAlbumId,  setSelectedAlbumId]  = useState(null);

  const [artists, setArtists] = useState([]);
  const [albums,  setAlbums]  = useState([]);
  const [tracks,  setTracks]  = useState([]);

  const [searchTerm, setSearchTerm] = useState("");
  const [showAlbums, setShowAlbums] = useState(false);

  const [ytResults, setYtResults] = useState([]);
  const [ytLoading, setYtLoading] = useState(false);
  const debounceRef = useRef(null);

  // ─── переход со второй страницы ──────────────────────────────────────
  useEffect(() => {
    if (location.state?.artistId && !location.state?.albumId) {
      setSelectedArtistId(location.state.artistId);
      setActiveSection("artist");
    }
    if (location.state?.artistId && location.state?.albumId) {
      setSelectedArtistId(location.state.artistId);
      setSelectedAlbumId(location.state.albumId);
      setActiveSection("album");
    }
  }, [location.state]);

  // ─── загрузка данных ──────────────────────────────────────────────────
  useEffect(() => {
    fetch(`${API}/artists`)
      .then((res) => res.json())
      .then((data) => setArtists(data || []))
      .catch((err) => console.error("Ошибка загрузки артистов:", err));
  }, []);

  useEffect(() => {
    if (!selectedArtistId) return;
    fetch(`${API}/artists/${selectedArtistId}/albums`)
      .then((res) => res.json())
      .then((data) => setAlbums(data || []))
      .catch((err) => console.error("Ошибка загрузки альбомов:", err));
  }, [selectedArtistId]);

  useEffect(() => {
    if (!selectedAlbumId) return;
    fetch(`${API}/albums/${selectedAlbumId}/tracks`)
      .then((res) => res.json())
      .then((data) => setTracks(data || []))
      .catch((err) => console.error("Ошибка загрузки треков:", err));
  }, [selectedAlbumId]);

  // ─── YouTube-поиск с дебаунсом ────────────────────────────────────────
  useEffect(() => {
    if (!searchTerm.trim()) {
      setYtResults([]);
      return;
    }
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setYtLoading(true);
      fetch(`${API}/search?q=${encodeURIComponent(searchTerm)}`)
        .then((res) => res.json())
        .then((data) => setYtResults(Array.isArray(data) ? data : []))
        .catch((err) => console.error("Ошибка поиска YouTube:", err))
        .finally(() => setYtLoading(false));
    }, 400);
    return () => clearTimeout(debounceRef.current);
  }, [searchTerm]);

  const artist = artists.find((a) => a.id === selectedArtistId);

  const formatDuration = (secs) => {
    if (!secs) return "";
    return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  };

  const handleYtTrackClick = (track) => {
    navigate("/second", { state: { track: { ...track, ytId: track.id } } });
    setSearchTerm("");
    setYtResults([]);
  };

  const handleLocalTrackClick = (track) => {
    navigate("/second", { state: { track } });
  };

  return (
    <>
      {/* ─── поиск ─────────────────────────────────────────────────── */}
      <div className={styles.searchWrapper}>
        <input
          type="text"
          placeholder="Type here..."
          className={styles.searchInput_3}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />

        {searchTerm && (
          <ul className={styles.suggestions}>
            {ytLoading && <li className={styles.noResults}>Поиск...</li>}

            {!ytLoading && ytResults.length > 0 && (
              <li className={styles.suggestionGroup}>YouTube</li>
            )}

            {!ytLoading && ytResults.map((track) => (
              <li key={`yt-${track.id}`}>
                <button className={styles.suggestionItem}
                  onClick={() => handleYtTrackClick(track)}>
                  {track.thumbnail && (
                    <img src={track.thumbnail} alt="" className={styles.suggestionThumb} />
                  )}
                  <span className={styles.suggestionText}>
                    <span>{track.title}</span>
                    <span className={styles.suggestionMeta}>
                      {track.uploader}
                      {track.duration ? ` · ${formatDuration(track.duration)}` : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}

            {!ytLoading && ytResults.length === 0 && (
              <li className={styles.noResults}>Ничего не найдено</li>
            )}
          </ul>
        )}
      </div>

      {/* ─── стартовый экран ────────────────────────────────────────── */}
      {!artist && (
        <section className={styles.startInfo}>
          <h2>Добро пожаловать в музыкальную библиотеку</h2>
          <p>Воспользуйтесь поиском, чтобы найти артиста или альбом.</p>
        </section>
      )}

      {/* ─── карточка артиста ───────────────────────────────────────── */}
      {activeSection === "artist" && artist && (
        <section className={styles.info_about}>
          <div className={styles.connect}>
            <div className={styles.artist_info}>
              <img src={artist.image} alt={artist.name} />
              <button className={styles.Choose_album}
                onClick={() => setShowAlbums(!showAlbums)}>
                Выбрать альбом
              </button>
              {showAlbums && (
                <div className={styles.albumList}>
                  {albums.filter((al) => al.artist_id === artist.id).map((al) => (
                    <button key={al.id} className={styles.albumLink}
                      onClick={() => {
                        setSelectedAlbumId(al.id);
                        setActiveSection("album");
                        setShowAlbums(false);
                      }}>
                      {al.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className={styles.short_info_about_artist}>
              <ul className={styles.text_info}>
                <li>{artist.description}</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* ─── альбом ─────────────────────────────────────────────────── */}
      {activeSection === "album" && (
        <section className={styles.album_section}>
          <div className={styles.album_info}>
            <div className={styles.album_text}>
              <h2>{albums.find((al) => al.id === selectedAlbumId)?.name}</h2>
              <p>{albums.find((al) => al.id === selectedAlbumId)?.description}</p>
              <button className={styles.backButton}
                onClick={() => { setActiveSection("artist"); setSelectedAlbumId(null); }}>
                Вернуться к артисту
              </button>
              <div className={styles.trackList}>
                {tracks.map((track) => (
                  <button key={track.id} className={styles.trackButton}
                    onClick={() => handleLocalTrackClick(track)}>
                    {track.name}
                  </button>
                ))}
              </div>
            </div>
            <img src={albums.find((al) => al.id === selectedAlbumId)?.cover} alt="" />
          </div>
        </section>
      )}
    </>
  );
}