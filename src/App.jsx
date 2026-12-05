import { useEffect, useState } from "react";
import {
  Timestamp,
  addDoc,
  collection,
  doc,
  getDocs,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { parseReport } from "./gemini";
import {
  formatAge,
  getConfidenceLabel,
  getTrustScore,
  rankBestOptions,
  sortReportsByNewest,
} from "./trust";
import "./App.css";

const STATIONS = [
  "District Court",
  "Shivajinagar",
  "Civil Court",
  "Mandai",
  "Swargate",
];

const VOTED_STORAGE_KEY = "lastmile_voted_ids";

const DEMO_REPORTS = [
  {
    text: "Auto queue about 20 min at exit 2",
    confirms: 5,
    disputes: 0,
    ageMinutes: 10,
    parsed: {
      mode: "auto",
      issue: "Auto queue ~20 min",
      location: "Exit 2",
      waitMinutes: 20,
    },
  },
  {
    text: "Shared autos easily available outside gate 1, 5 min wait",
    confirms: 3,
    disputes: 1,
    ageMinutes: 25,
    parsed: {
      mode: "auto",
      issue: "Shared autos easily available",
      location: "Gate 1",
      waitMinutes: 5,
    },
  },
  {
    text: "Bus 12 just left, next one in around 15 min",
    confirms: 4,
    disputes: 1,
    ageMinutes: 15,
    parsed: {
      mode: "bus",
      issue: "Bus 12 just left",
      location: "",
      waitMinutes: 15,
    },
  },
  {
    text: "PMPML feeder bus waiting at exit 1, leaving soon",
    confirms: 2,
    disputes: 0,
    ageMinutes: 5,
    parsed: {
      mode: "bus",
      issue: "PMPML feeder bus waiting",
      location: "Exit 1",
      waitMinutes: null,
    },
  },
  {
    text: "Cab surge is high, Ola showing 25 min pickup",
    confirms: 1,
    disputes: 2,
    ageMinutes: 40,
    parsed: {
      mode: "cab",
      issue: "High cab surge on Ola",
      location: "",
      waitMinutes: 25,
    },
  },
  {
    text: "Rasta baha gela exit 2 javal, paani sachlay, walk tough",
    confirms: 3,
    disputes: 0,
    ageMinutes: 20,
    parsed: {
      mode: "walk",
      issue: "Waterlogging makes walking tough",
      location: "Exit 2",
      waitMinutes: null,
    },
  },
  {
    text: "10 min walk to the court complex, footpath clear",
    confirms: 2,
    disputes: 0,
    ageMinutes: 30,
    parsed: {
      mode: "walk",
      issue: "Footpath clear to court complex",
      location: "Court complex",
      waitMinutes: 10,
    },
  },
  {
    text: "Auto drivers refusing short rides at exit 3",
    confirms: 0,
    disputes: 3,
    ageMinutes: 90,
    parsed: {
      mode: "auto",
      issue: "Auto drivers refusing short rides",
      location: "Exit 3",
      waitMinutes: null,
    },
  },
];

function loadVotedIds() {
  try {
    const raw = localStorage.getItem(VOTED_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr) : new Set();
  } catch {
    return new Set();
  }
}

function saveVotedIds(ids) {
  try {
    localStorage.setItem(VOTED_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function confidenceClass(label) {
  if (label === "High") return "badge badge-high";
  if (label === "Medium") return "badge badge-medium";
  return "badge badge-low";
}

function App() {
  const [station, setStation] = useState(STATIONS[0]);
  const [feedState, setFeedState] = useState({ station: null, reports: [] });
  const [reportText, setReportText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [votingId, setVotingId] = useState(null);
  const [preview, setPreview] = useState(null);
  const [votedIds, setVotedIds] = useState(() => loadVotedIds());
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let unsubscribe = () => {};

    try {
      const q = query(
        collection(db, "reports"),
        where("station", "==", station)
      );
      unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const items = snapshot.docs.map((docSnap) => ({
            id: docSnap.id,
            ...docSnap.data(),
          }));
          setFeedState({ station, reports: items });
          setError("");
        },
        (err) => {
          setFeedState({ station, reports: [] });
          setError(err?.message || "Failed to load live reports.");
        }
      );
    } catch (err) {
      queueMicrotask(() => {
        setFeedState({ station, reports: [] });
        setError(err?.message || "Failed to connect to Firestore.");
      });
    }

    return () => unsubscribe();
  }, [station]);

  const loadingFeed = feedState.station !== station;
  const reports = loadingFeed ? [] : feedState.reports;

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = reportText.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setError("");

    try {
      const parsed = await parseReport(trimmed);
      setPreview(parsed);

      const docRef = await addDoc(collection(db, "reports"), {
        station,
        text: trimmed,
        parsed,
        confirms: 0,
        disputes: 0,
        createdAt: serverTimestamp(),
      });

      setVotedIds((prev) => {
        const next = new Set(prev);
        next.add(docRef.id);
        saveVotedIds(next);
        return next;
      });
      setReportText("");
    } catch (err) {
      setError(err?.message || "Failed to submit report.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVote(id, field) {
    if (votedIds.has(id) || votingId === id) return;

    setVotingId(id);
    setError("");

    try {
      await updateDoc(doc(db, "reports", id), {
        [field]: increment(1),
      });

      setVotedIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        saveVotedIds(next);
        return next;
      });
    } catch (err) {
      setError(err?.message || "Failed to record vote.");
    } finally {
      setVotingId(null);
    }
  }

  async function handleLoadDemo() {
    if (loadingDemo) return;
    setLoadingDemo(true);
    setError("");

    try {
      const demoQuery = query(
        collection(db, "reports"),
        where("station", "==", station),
        where("demo", "==", true)
      );
      const existingDemo = await getDocs(demoQuery);

      const batch = writeBatch(db);
      for (const docSnap of existingDemo.docs) {
        batch.delete(docSnap.ref);
      }

      const baseNow = Date.now();
      for (const item of DEMO_REPORTS) {
        const ref = doc(collection(db, "reports"));
        batch.set(ref, {
          station,
          text: item.text,
          parsed: item.parsed,
          confirms: item.confirms,
          disputes: item.disputes,
          demo: true,
          createdAt: Timestamp.fromMillis(baseNow - item.ageMinutes * 60000),
        });
      }

      await batch.commit();
      setNow(Date.now());
    } catch (err) {
      setError(err?.message || "Failed to load demo data.");
    } finally {
      setLoadingDemo(false);
    }
  }

  const sortedReports = sortReportsByNewest(reports, now);
  const bestOptions = rankBestOptions(sortedReports, now);

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <h1>LastMile AI</h1>
          <p>Live rider-verified onward travel near Pune Metro stations</p>
        </div>

        <div className="station-bar">
          <label htmlFor="station-select">Station</label>
          <select
            id="station-select"
            className="station-select"
            value={station}
            onChange={(e) => {
              setStation(e.target.value);
              setPreview(null);
              setError("");
            }}
          >
            {STATIONS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            onClick={handleLoadDemo}
            disabled={loadingDemo}
          >
            {loadingDemo ? "Loading demo..." : "Load demo data"}
          </button>
        </div>
      </header>

      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="btn" onClick={() => setError("")}>
            Dismiss
          </button>
        </div>
      )}

      <section className="card section">
        <div className="section-header">
          <h2>Report onward conditions at {station}</h2>
        </div>

        <form className="report-form" onSubmit={handleSubmit}>
          <textarea
            className="report-textarea"
            placeholder="e.g. Auto queue 15 min at exit 2, or feeder bus waiting at gate 1..."
            value={reportText}
            onChange={(e) => setReportText(e.target.value)}
            disabled={submitting}
          />
          <div className="form-actions">
            <span className="form-hint">
              Gemini extracts mode, issue, location &amp; wait time; community votes decide trust.
            </span>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !reportText.trim()}
            >
              {submitting ? "Parsing & posting..." : "Submit report"}
            </button>
          </div>
        </form>

        {preview && (
          <div className="parsed-preview">
            <div className="parsed-preview-title">Last parsed report</div>
            <div className="parsed-chips">
              <span className="chip chip-mode">{preview.mode}</span>
              {preview.issue && <span className="chip">Issue: {preview.issue}</span>}
              {preview.location && (
                <span className="chip">Location: {preview.location}</span>
              )}
              <span className="chip">
                Wait:{" "}
                {preview.waitMinutes !== null ? `~${preview.waitMinutes} min` : "N/A"}
              </span>
            </div>
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-header">
          <h2>Best onward options</h2>
          <span className="section-subtitle">Top 3 modes by community trust</span>
        </div>

        {loadingFeed ? (
          <div className="card state-box">Loading onward options...</div>
        ) : bestOptions.length === 0 ? (
          <div className="card state-box">
            No onward options ranked yet for {station}. Submit a report or load demo data.
          </div>
        ) : (
          <div className="options-grid">
            {bestOptions.map((opt) => (
              <article key={opt.mode} className="card option-card">
                <div className="option-top">
                  <span className="option-mode">{opt.mode}</span>
                  <span className={confidenceClass(opt.confidence)}>
                    {opt.confidence}
                  </span>
                </div>
                <div className="option-meta">
                  {opt.confirms} {opt.confirms === 1 ? "confirm" : "confirms"}
                </div>
                <p className="option-summary">{opt.summary}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-header">
          <h2>Live rider feed</h2>
          <span className="section-subtitle">
            {sortedReports.length}{" "}
            {sortedReports.length === 1 ? "report" : "reports"}
          </span>
        </div>

        {loadingFeed ? (
          <div className="card state-box">Loading live reports for {station}...</div>
        ) : sortedReports.length === 0 ? (
          <div className="card state-box">
            No reports yet for {station}. Be the first to share what you see outside the gate!
          </div>
        ) : (
          <div className="feed-list">
            {sortedReports.map((report) => {
              const score = getTrustScore(report, now);
              const confidence = getConfidenceLabel(score, report.confirms);
              const hasVoted = votedIds.has(report.id);
              const isVoting = votingId === report.id;
              const parsed = report.parsed || {};

              return (
                <article key={report.id} className="card feed-item">
                  <div className="feed-top">
                    <div className="feed-badges">
                      <span className="chip chip-mode">{parsed.mode || "other"}</span>
                      <span className={confidenceClass(confidence)}>
                        {confidence} ({Math.round(score * 100)}%)
                      </span>
                      {parsed.location && (
                        <span className="chip">{parsed.location}</span>
                      )}
                      {typeof parsed.waitMinutes === "number" && (
                        <span className="chip">~{parsed.waitMinutes} min wait</span>
                      )}
                    </div>
                    <span className="feed-age">
                      {formatAge(report.createdAt, now)}
                    </span>
                  </div>

                  <p className="feed-text">{report.text}</p>

                  {parsed.issue && (
                    <div className="feed-parsed">Parsed issue: {parsed.issue}</div>
                  )}

                  <div className="feed-actions">
                    <div className="vote-buttons">
                      <button
                        type="button"
                        className="vote-btn"
                        disabled={hasVoted || isVoting}
                        onClick={() => handleVote(report.id, "confirms")}
                      >
                        Confirm ({report.confirms ?? 0})
                      </button>
                      <button
                        type="button"
                        className="vote-btn"
                        disabled={hasVoted || isVoting}
                        onClick={() => handleVote(report.id, "disputes")}
                      >
                        Dispute ({report.disputes ?? 0})
                      </button>
                    </div>
                    {hasVoted && (
                      <span className="voted-note">You voted on this report</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default App;
