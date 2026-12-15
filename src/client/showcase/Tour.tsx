import { useRef, useState } from 'react';
import { Icon } from '../components/LabIcons';
import { chapters, chapterAt, chapterHash, frameRate, type Chapter } from './chapters';
import movie from './ThoughtLab.mp4';
import poster from './preview.jpg';
import captions from './captions.vtt?url';
import './tour.css';

const workspace = location.pathname;
const labURL = (chapter: Chapter) => workspace + chapterHash(chapter);
const timeLabel = (frame: number) => '0:' + String(Math.round(frame / frameRate)).padStart(2, '0');

export default function Tour() {
  const video = useRef<HTMLVideoElement>(null);
  const [current, setCurrent] = useState<Chapter>(chapters[0]);
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);

  function jump(chapter: Chapter) {
    const player = video.current;
    setCurrent(chapter);
    setFinished(false);
    setBlocked(false);
    if (failed || !player) return;
    // Seek to the centre of the opening frame. Some browsers round exact cut times down.
    player.currentTime = (chapter.frame + 0.5) / frameRate;
    void player.play().catch((error: DOMException) => {
      if (error.name !== 'AbortError') setBlocked(true);
    });
    const box = player.getBoundingClientRect();
    if (box.top < 0 || box.bottom > innerHeight) player.scrollIntoView({ block: 'nearest' });
  }

  return (
    <main className="tour">
      <header className="tour-bar">
        <a href={workspace} className="tour-brand">
          <svg className="brand-orbit" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <ellipse
              cx="16"
              cy="16"
              rx="15"
              ry="6.5"
              transform="rotate(-41 16 16)"
              stroke="currentColor"
              strokeWidth="1.7"
            />
            <circle cx="16" cy="16" r="7" fill="currentColor" />
            <path d="M5 24c4 1 12-4 18-10" stroke="var(--bg-main)" strokeWidth="1.8" />
          </svg>
          ThoughtLab
        </a>
        <a href={workspace + '#guided'}>
          All 28 labs <Icon name="right" size={17} />
        </a>
      </header>
      <div className="tour-intro">
        <h1>Lab tour</h1>
        <p>Watch the 48-second tour. Select a chapter to play it or use its arrow to try the experiment.</p>
      </div>
      <div className="tour-grid">
        <section aria-label="Video and experiment">
          <div className="tour-stage">
            {failed ? (
              <div className="tour-error" role="status">
                <strong>The video couldn’t load.</strong>
                <span>You can still read the transcript and try each experiment.</span>
                <button
                  onClick={() => {
                    setFailed(false);
                    setStarted(false);
                    setBlocked(false);
                    setFinished(false);
                    setCurrent(chapters[0]);
                  }}
                >
                  Reload video
                </button>
              </div>
            ) : (
              <>
                <video
                  ref={video}
                  src={movie}
                  poster={poster}
                  preload="none"
                  controls={started || blocked}
                  playsInline
                  aria-label="ThoughtLab video tour"
                  aria-describedby="tour-help"
                  onTimeUpdate={(e) => setCurrent(chapterAt(e.currentTarget.currentTime))}
                  onPlay={() => {
                    setStarted(true);
                    setBlocked(false);
                    setFinished(false);
                  }}
                  onEnded={() => setFinished(true)}
                  onSeeked={(e) => {
                    if (!e.currentTarget.ended) setFinished(false);
                  }}
                  onError={() => {
                    setFailed(true);
                    setFinished(false);
                  }}
                >
                  <track kind="captions" srcLang="en" label="English" src={captions} />
                </video>
                {!started && !blocked && (
                  <button className="tour-play" onClick={() => jump(chapters[0])}>
                    <span>
                      <Icon name="play" size={17} />
                      Play tour
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
          {blocked && !failed && <p role="status">Use the video’s play button to start playback.</p>}
          <div className="tour-activity">
            <div>
              <small>{finished ? 'Up next' : 'Try it yourself'}</small>
              <h2>{finished ? 'Explore all 28 labs' : current.title}</h2>
            </div>
            <a className="tour-cta" href={finished ? workspace + '#guided' : labURL(current)}>
              {finished ? 'Browse labs' : current.action} <Icon name="right" size={18} />
            </a>
          </div>
        </section>
        <nav className="tour-chapters" aria-label="Video chapters">
          <h2>Chapters</h2>
          {chapters.map((chapter) => (
            <div className="tour-chapter" key={chapter.frame}>
              <button onClick={() => jump(chapter)} aria-current={current === chapter ? 'time' : undefined}>
                <span>{timeLabel(chapter.frame)}</span>
                {chapter.title}
              </button>
              <a href={labURL(chapter)} aria-label={chapter.action} title={chapter.action}>
                <Icon name="right" size={17} />
              </a>
            </div>
          ))}
        </nav>
      </div>
      <footer>
        <div className="tour-info">
          <p id="tour-help">Silent video with on-screen explanations</p>
          <a href={movie} download="ThoughtLab.mp4">
            Download MP4 <Icon name="down" size={16} />
          </a>
        </div>
        <details className="tour-script">
          <summary>Read the transcript</summary>
          {chapters.map((chapter) => (
            <section key={chapter.frame}>
              <h3>
                <span>{timeLabel(chapter.frame)}</span> {chapter.title}
              </h3>
              <p>{chapter.text}</p>
              <a href={labURL(chapter)}>
                {chapter.action} <Icon name="right" size={15} />
              </a>
            </section>
          ))}
        </details>
      </footer>
    </main>
  );
}
