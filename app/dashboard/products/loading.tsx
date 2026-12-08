export default function ProductsLoading() {
  return (
    <section aria-label="Loading products" className="products-page">
      <div className="products-page-heading">
        <div>
          <div className="loading-line loading-eyebrow" />
          <div className="loading-line loading-title" />
          <div className="loading-line loading-subtitle" />
        </div>
      </div>
      <div className="product-summary-grid">
        {[0, 1, 2, 3].map((item) => (
          <div className="product-summary-skeleton" key={item}>
            <span className="loading-line" />
            <span className="loading-line" />
          </div>
        ))}
      </div>
      <div className="products-loading-card">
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
