import styles from "./reader.module.css";

export default function ListeningBook() {
  return (
    <svg viewBox="0 0 320 164" className={styles.listeningBook} aria-hidden="true">
      <defs>
        <linearGradient id="pages" x2="0.12" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#baceff" />
        </linearGradient>
        <linearGradient id="binding">
          <stop stopColor="#4195ff" />
          <stop offset=".5" stopColor="#484ce1" />
          <stop offset="1" stopColor="#9761ff" />
        </linearGradient>
        <path id="spark" d="M0-9Q1-1 7 0 1 1 0 9-1 1-7 0-1-1 0-9" />
      </defs>
      <g fill="none" stroke="currentColor">
        <ellipse cx="160" cy="86" rx="135" ry="38" transform="rotate(-11 160 86)" opacity=".28" />
        <ellipse cx="160" cy="86" rx="105" ry="58" transform="rotate(12 160 86)" opacity=".17" />
      </g>
      <g fill="currentColor">
        <use href="#spark" x="62" y="78" />
        <use href="#spark" x="250" y="100" />
        <circle cx="103" cy="34" r="2" />
        <circle cx="42" cy="119" r="2.5" />
        <circle cx="206" cy="19" r="1.5" />
        <circle cx="265" cy="47" r="2" />
      </g>
      <g fill="#ffb84f">
        <use href="#spark" x="225" y="43" />
        <use href="#spark" transform="translate(128 16) scale(.6)" />
        <circle cx="76" cy="126" r="1.8" />
      </g>
      <g stroke="url(#binding)" strokeWidth="6" strokeLinecap="round">
        <path d="M112 52v6m12-16v26m12-34v42m12-29v16m12-40v64m12-51v38m12-29v20m12-26v32m12-20v8" />
      </g>
      <path fill="url(#binding)" d="M87 91q29-3 73 18 44-21 73-18l13 40q1 4-4 4-44-2-75 13h-14q-31-15-75-13-5 0-4-4Z" />
      {[false, true].map((flip) => (
        <g key={String(flip)} transform={flip ? "translate(320 0) scale(-1 1)" : undefined}>
          <path fill="#91acff" d="M91 88q40 0 69 23v32q-34-15-80-13Z" />
          <path fill="url(#pages)" d="M94 82q29 1 66 29v30q-30-15-76-15Z" />
          <path fill="#879eee" d="M92 103q39 2 68 33-36-21-71-17Z" />
          <path fill="url(#pages)" stroke="#e6edff" strokeWidth=".9" d="M105 72q30 4 55 39v28q-29-26-66-25Z" />
          <path stroke="#93adea" strokeLinecap="round" opacity=".7" fill="none" d="M109 86q23 5 41 26m-43-19q22 4 42 24m-44-17q18 3 30 12" />
        </g>
      ))}
      <path fill="#f79746" d="M192 119l6 26 6-7 8 4-7-27Z" />
    </svg>
  );
}
