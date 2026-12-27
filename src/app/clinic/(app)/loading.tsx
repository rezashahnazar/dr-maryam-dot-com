/** The shape of a screen, for the moment before it is here. */
export default function Loading() {
  return (
    <div className="bones" data-skeleton aria-busy="true" aria-label="در حال باز شدن">
      <header className="top"><div><h1><i /></h1><p><i /></p></div></header>
      <div className="two"><section className="panel">{[0, 1, 2, 3, 4, 5].map((n) => <p key={n}><i /><i /></p>)}</section><section className="panel">{[0, 1, 2, 3].map((n) => <p key={n}><i /></p>)}</section></div>
    </div>
  );
}
