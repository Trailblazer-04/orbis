export default function CustomersLoading() {
  return (
    <section aria-label="Loading customers" className="customers-page">
      <div className="customers-page-heading">
        <div>
          <div className="loading-line loading-eyebrow" />
          <div className="loading-line loading-title" />
          <div className="loading-line loading-subtitle" />
        </div>
      </div>
      <div className="customers-loading-card">
        <div className="loading-line loading-toolbar" />
        <div className="loading-table">
          {[0, 1, 2, 3, 4].map((row) => (
            <div className="loading-table-row" key={row}>
              <span className="loading-line" />
              <span className="loading-line" />
              <span className="loading-line" />
              <span className="loading-line" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
