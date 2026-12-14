import { useState } from 'react';
import { Icon } from '../components/LabIcons';
import type { Lesson } from './catalog';
import {
  challengeNote,
  correctPrediction,
  formatInput,
  formatValue,
  lessonLink,
  type Result,
} from './investigation';

export function LabReport({ lesson: l, result }: { lesson: Lesson; result?: Result }) {
  const [reflection, setReflection] = useState('');
  const before = l.model.run(l.from);
  const after = l.model.run(l.to);
  const trials = [before, after, ...(result ? [l.model.run(result.input)] : [])];
  return (
    <article className="lab-paper">
      <div className="paper-actions">
        <button className="guided-primary" onClick={() => window.print()}>
          <Icon name="print" />
          Print or save PDF
        </button>
      </div>
      <small>
        ThoughtLab　 /　 {l.model.name}　 /　 {result ? 'Lab report' : 'Worksheet'}
      </small>
      <h2>{l.title}</h2>
      <div className="paper-info">
        <span>Name</span>
        <span>Date</span>
      </div>
      <h3>01　Predict</h3>
      <p>{l.question}</p>
      {result ? (
        <p>
          My prediction was “{l.choices[result.answer]}”. The model showed “
          {l.choices[correctPrediction(before, after)]}”.
        </p>
      ) : (
        <p className="paper-choices">
          {l.choices.map((c) => (
            <span key={c}>○　{c}</span>
          ))}
        </p>
      )}
      <h3>02　Test and measure</h3>
      <p>
        {l.goal} {challengeNote(l)}
      </p>
      <table>
        <thead>
          <tr>
            <th>Setup</th>
            <th>{l.model.dial.label}</th>
            <th>{l.model.measure}</th>
          </tr>
        </thead>
        <tbody>
          {trials.map((t, i) => (
            <tr key={i}>
              <td>{['Original', 'Changed', 'My solution'][i]}</td>
              <td>{formatInput(l, t.input)}</td>
              <td>{result ? formatValue(l, t) : ''}</td>
            </tr>
          ))}
          {!result &&
            [1, 2, 3].map((n) => (
              <tr key={n}>
                <td>Trial {n}</td>
                <td></td>
                <td></td>
              </tr>
            ))}
        </tbody>
      </table>
      <h3>03　Explain</h3>
      {result ? (
        <>
          <p>{l.why}</p>
          <p>{l.takeaway}</p>
        </>
      ) : null}
      <p>
        What changed when you adjusted the {l.model.dial.label.toLowerCase()}? Use two measurements to support
        your answer.
      </p>
      {result && (
        <label className="paper-draft">
          <textarea
            aria-label="My explanation"
            placeholder="Write your own explanation here before printing…"
            maxLength={500}
            rows={3}
            value={reflection}
            onChange={(e) => setReflection(e.currentTarget.value)}
          />
          <small>Only included in your printout. Leaving this report clears your writing.</small>
        </label>
      )}
      {reflection ? (
        <p className="paper-reflection">{reflection}</p>
      ) : (
        <div className={'write-lines' + (result ? ' on-paper' : '')} aria-hidden="true" />
      )}
      <p className="paper-model">
        <b>{l.model.equation}</b>　{l.model.assumption}
      </p>
      <div className="paper-source">
        Recreate the experiment　<a href={lessonLink(l.id)}>{lessonLink(l.id)}</a>
      </div>
    </article>
  );
}
