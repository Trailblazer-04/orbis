"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { deleteBomAction, saveBomAction } from "@/app/dashboard/bom/actions";
import type { BillOfMaterials, BomItem } from "@/lib/validations/manufacturing";

type ProductOption = {
  id: string;
  name: string;
  sku: string;
  item_type: "finished_good" | "raw_material" | "component";
  available_stock: number;
  low_stock_threshold: number;
  cost_price?: number;
  selling_price?: number;
};

type BomDialog =
  | { mode: "edit"; productId?: string }
  | { mode: "delete"; bom: BillOfMaterials }
  | null;

export function BomManagement({
  boms: initialBoms,
  bomItems: initialItems,
  products,
  canManage,
  isRestaurantBusiness = false,
  loadError,
}: {
  boms: BillOfMaterials[];
  bomItems: BomItem[];
  products: ProductOption[];
  canManage: boolean;
  isRestaurantBusiness?: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [boms, setBoms] = useState<BillOfMaterials[]>(initialBoms);
  const [dialog, setDialog] = useState<BomDialog>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  const itemsByBom = useMemo(() => {
    const map = new Map<string, BomItem[]>();
    for (const item of initialItems) {
      const list = map.get(item.bom_id) ?? [];
      list.push(item);
      map.set(item.bom_id, list);
    }
    return map;
  }, [initialItems]);

  const finishedProducts = products.filter(
    (p) => p.item_type === "finished_good",
  );
  const rawMaterials = products.filter(
    (p) => p.item_type === "raw_material" || p.item_type === "component",
  );

  const filteredBoms = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    if (!normalized) return boms;
    return boms.filter((bom) => {
      const product = productById.get(bom.product_id);
      return (
        (product?.name ?? "").toLowerCase().includes(normalized) ||
        (product?.sku ?? "").toLowerCase().includes(normalized)
      );
    });
  }, [boms, searchQuery, productById]);

  const canCreate = canManage && products.length >= 2;

  return (
    <section className="settings-page">
      <header className="service-page-header">
        <div>
          <p className="overview-eyebrow">
            {isRestaurantBusiness
              ? "RECIPES & PORTION COSTING"
              : "MANUFACTURING RECIPES"}
          </p>
          <h1>
            {isRestaurantBusiness
              ? "Recipes & Costing"
              : "Bill of Materials (BOM)"}
          </h1>
          <p className="service-page-subtitle">
            {isRestaurantBusiness
              ? "Define ingredients and prepared components per menu item so confirmed orders automatically deduct Kitchen Stock."
              : "Define the raw materials and exact quantities required to manufacture each finished product."}
          </p>
        </div>
        <div className="products-heading-actions">
          {isRestaurantBusiness && (
            <>
              <Link
                className="customer-secondary-button"
                href="/dashboard/products"
              >
                Menu Items
              </Link>
              <Link
                className="customer-secondary-button"
                href="/dashboard/inventory"
              >
                Kitchen Stock →
              </Link>
            </>
          )}
          {canManage && (
            <button
              className="customer-primary-button"
              disabled={!canCreate}
              onClick={() => setDialog({ mode: "edit" })}
              type="button"
            >
              <span>+</span>
              {isRestaurantBusiness ? "Define recipe" : "Define BOM"}
            </button>
          )}
        </div>
      </header>

      {loadError && (
        <p className="customer-page-error" role="alert">
          {loadError}
        </p>
      )}

      {canManage && products.length < 2 && (
        <div className="overview-first-data" role="status">
          <strong>
            {isRestaurantBusiness
              ? "Add menu items and ingredients first."
              : "Add finished products and raw materials first."}
          </strong>
          <p>
            {isRestaurantBusiness
              ? "Create at least one Menu Item and one Ingredient in Menu Items before defining a recipe."
              : "Create at least one Finished Good and one Raw Material in Products before defining a Bill of Materials."}
          </p>
          <div>
            <Link href="/dashboard/products">
              {isRestaurantBusiness ? "Open Menu Items" : "Open Products"}
            </Link>
          </div>
        </div>
      )}

      <div className="service-summary-strip">
        <article className="settings-stat-box">
          <dt>{isRestaurantBusiness ? "Defined recipes" : "Defined BOMs"}</dt>
          <dd>{boms.length}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>{isRestaurantBusiness ? "Menu items" : "Finished goods"}</dt>
          <dd>{finishedProducts.length}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>
            {isRestaurantBusiness ? "Ingredients & prep" : "Raw materials"}
          </dt>
          <dd>{rawMaterials.length}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>
            {isRestaurantBusiness ? "Ingredient links" : "Total material links"}
          </dt>
          <dd>{initialItems.length}</dd>
        </article>
      </div>

      <article className="customers-card">
        <div className="customers-toolbar">
          <label className="customer-search">
            <svg
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              viewBox="0 0 24 24"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              aria-label="Search BOMs"
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              placeholder="Search by product name or SKU..."
              type="search"
              value={searchQuery}
            />
          </label>
        </div>

        {filteredBoms.length === 0 ? (
          <div className="service-empty-state">
            <h2>No Bills of Materials defined yet</h2>
            <p>
              Define the raw materials required per unit so Production Orders
              can automatically check stock and deduct materials.
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>
                    {isRestaurantBusiness ? "Menu Item" : "Finished Product"}
                  </th>
                  <th>
                    {isRestaurantBusiness
                      ? "Required Ingredients (per 1 serving)"
                      : "Required Materials (per 1 unit)"}
                  </th>
                  <th>
                    {isRestaurantBusiness
                      ? "Recipe / Plate Cost"
                      : "Recipe / Unit Cost"}
                  </th>
                  <th>
                    {isRestaurantBusiness ? "Max Servings" : "Max Buildable"}
                  </th>
                  {canManage && <th className="team-actions-col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredBoms.map((bom) => {
                  const product = productById.get(bom.product_id);
                  const items = itemsByBom.get(bom.id) ?? [];
                  const maxBuildable =
                    items.length > 0
                      ? Math.min(
                          ...items.map((item) => {
                            const mat = productById.get(item.material_id);
                            return mat
                              ? Math.floor(
                                  mat.available_stock / item.quantity_per_unit,
                                )
                              : 0;
                          }),
                        )
                      : 0;

                  return (
                    <tr key={bom.id}>
                      <td>
                        <div className="service-name-cell">
                          <strong>{product?.name ?? "Product"}</strong>
                          <small>
                            {product?.sku ?? ""} · In stock:{" "}
                            {product?.available_stock ?? 0}
                          </small>
                        </div>
                      </td>
                      <td>
                        <div className="agency-channel-list">
                          {items.map((item) => {
                            const mat = productById.get(item.material_id);
                            return (
                              <span className="agency-channel-chip" key={item.id}>
                                {mat?.name ?? "Material"}: {item.quantity_per_unit}{" "}
                                {item.unit_label} (avail {mat?.available_stock ?? 0})
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td>
                        {(() => {
                          const recipeCost = items.reduce((sum, item) => {
                            const mat = productById.get(item.material_id);
                            return (
                              sum +
                              item.quantity_per_unit * (mat?.cost_price ?? 0)
                            );
                          }, 0);
                          const sell = product?.selling_price ?? 0;
                          const marginPct =
                            sell > 0 ? ((sell - recipeCost) / sell) * 100 : null;
                          return (
                            <div className="service-name-cell">
                              <strong>${recipeCost.toFixed(2)}</strong>
                              {marginPct !== null ? (
                                <small>
                                  {marginPct.toFixed(1)}% margin (price ₹
                                  {sell.toFixed(2)})
                                </small>
                              ) : null}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="team-date-cell">
                        <strong>{maxBuildable} units</strong>
                      </td>
                      {canManage && (
                        <td className="team-actions-col team-invite-actions">
                          <button
                            className="settings-copy-button"
                            onClick={() =>
                              setDialog({
                                mode: "edit",
                                productId: bom.product_id,
                              })
                            }
                            type="button"
                          >
                            Edit
                          </button>
                          <button
                            className="customer-secondary-button team-remove-button"
                            onClick={() => setDialog({ mode: "delete", bom })}
                            type="button"
                          >
                            Delete
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {dialog && (
        <BomDialogModal
          boms={boms}
          dialog={dialog}
          itemsByBom={itemsByBom}
          onClose={() => setDialog(null)}
          onDeleted={(bomId) => {
            setBoms((current) => current.filter((b) => b.id !== bomId));
            setDialog(null);
            router.refresh();
          }}
          onSaved={() => {
            setDialog(null);
            router.refresh();
          }}
          products={products}
        />
      )}
    </section>
  );
}

function BomDialogModal({
  dialog,
  boms,
  itemsByBom,
  products,
  onClose,
  onSaved,
  onDeleted,
}: {
  dialog: Exclude<BomDialog, null>;
  boms: BillOfMaterials[];
  itemsByBom: Map<string, BomItem[]>;
  products: ProductOption[];
  onClose: () => void;
  onSaved: () => void;
  onDeleted: (bomId: string) => void;
}) {
  const isDeleting = dialog.mode === "delete";
  const initialProductId =
    dialog.mode === "edit"
      ? dialog.productId ??
        products.find((p) => p.item_type === "finished_good")?.id ??
        products[0]?.id ??
        ""
      : "";
  const existingBom = boms.find((b) => b.product_id === initialProductId);
  const existingItems = existingBom ? itemsByBom.get(existingBom.id) ?? [] : [];

  const [productId, setProductId] = useState(initialProductId);
  const [rows, setRows] = useState<
    { materialId: string; quantityPerUnit: number; unitLabel: string }[]
  >(() =>
    existingItems.length > 0
      ? existingItems.map((item) => ({
          materialId: item.material_id,
          quantityPerUnit: item.quantity_per_unit,
          unitLabel: item.unit_label,
        }))
      : [
          {
            materialId:
              products.find(
                (p) =>
                  p.id !== initialProductId &&
                  (p.item_type === "raw_material" ||
                    p.item_type === "component"),
              )?.id ??
              products.find((p) => p.id !== initialProductId)?.id ??
              "",
            quantityPerUnit: 1,
            unitLabel: "units",
          },
        ],
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [error, setError] = useState("");

  const materialOptions = products.filter((p) => p.id !== productId);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current) return;
    submitLock.current = true;
    setIsSubmitting(true);
    setError("");

    try {
      const formData = new FormData(event.currentTarget);
      formData.set("productId", productId);
      formData.set("items", JSON.stringify(rows));
      const response = await saveBomAction(formData);
      if (!response.success) {
        setError(response.message);
        return;
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save BOM.");
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleDelete() {
    if (dialog.mode !== "delete" || submitLock.current) return;
    submitLock.current = true;
    setIsSubmitting(true);
    setError("");

    try {
      const response = await deleteBomAction(dialog.bom.id);
      if (!response.success) {
        setError(response.message);
        return;
      }
      onDeleted(dialog.bom.id);
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="customer-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) onClose();
      }}
    >
      <section
        aria-labelledby="bom-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isDeleting ? "REMOVE BOM" : "BILL OF MATERIALS"}
            </p>
            <h2 id="bom-dialog-title">
              {isDeleting ? "Delete Bill of Materials?" : "Configure BOM"}
            </h2>
          </div>
          <button
            aria-label="Close dialog"
            className="customer-dialog-close"
            disabled={isSubmitting}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>

        {isDeleting ? (
          <div className="customer-delete-content">
            <p>Remove this Bill of Materials definition?</p>
            {error && (
              <p className="customer-page-error" role="alert">
                {error}
              </p>
            )}
            <div className="customer-dialog-actions">
              <button
                className="customer-secondary-button"
                disabled={isSubmitting}
                onClick={onClose}
                type="button"
              >
                Cancel
              </button>
              <button
                className="customer-danger-button"
                disabled={isSubmitting}
                onClick={handleDelete}
                type="button"
              >
                {isSubmitting ? "Deleting..." : "Delete BOM"}
              </button>
            </div>
          </div>
        ) : (
          <form className="settings-form" onSubmit={handleSubmit}>
            <div className="form-field">
              <label htmlFor="bom-product">Finished product</label>
              <select
                disabled={isSubmitting}
                id="bom-product"
                onChange={(event) => setProductId(event.currentTarget.value)}
                required
                value={productId}
              >
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name} ({product.sku})
                  </option>
                ))}
              </select>
            </div>

            <div className="settings-modules-header">
              <h3>Raw materials per 1 unit</h3>
              <button
                className="settings-copy-button"
                disabled={isSubmitting || materialOptions.length === 0}
                onClick={() =>
                  setRows((current) => [
                    ...current,
                    {
                      materialId: materialOptions[0]?.id ?? "",
                      quantityPerUnit: 1,
                      unitLabel: "units",
                    },
                  ])
                }
                type="button"
              >
                + Add material
              </button>
            </div>

            {rows.map((row, index) => (
              <div className="bom-row-grid" key={index}>
                <select
                  aria-label="Material"
                  className="team-role-select"
                  disabled={isSubmitting}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setRows((current) =>
                      current.map((item, idx) =>
                        idx === index ? { ...item, materialId: value } : item,
                      ),
                    );
                  }}
                  value={row.materialId}
                >
                  {materialOptions.map((mat) => (
                    <option key={mat.id} value={mat.id}>
                      {mat.name} ({mat.sku} · {mat.available_stock} avail)
                    </option>
                  ))}
                </select>

                <input
                  aria-label="Quantity per unit"
                  className="team-role-select"
                  disabled={isSubmitting}
                  min={1}
                  onChange={(event) => {
                    const qty = Math.max(1, Number(event.currentTarget.value));
                    setRows((current) =>
                      current.map((item, idx) =>
                        idx === index ? { ...item, quantityPerUnit: qty } : item,
                      ),
                    );
                  }}
                  type="number"
                  value={row.quantityPerUnit}
                />

                <input
                  aria-label="Unit label"
                  className="team-role-select"
                  disabled={isSubmitting}
                  maxLength={24}
                  onChange={(event) => {
                    const label = event.currentTarget.value;
                    setRows((current) =>
                      current.map((item, idx) =>
                        idx === index ? { ...item, unitLabel: label } : item,
                      ),
                    );
                  }}
                  placeholder="units / kg / m"
                  value={row.unitLabel}
                />

                {rows.length > 1 && (
                  <button
                    className="settings-copy-button"
                    disabled={isSubmitting}
                    onClick={() =>
                      setRows((current) =>
                        current.filter((_, idx) => idx !== index),
                      )
                    }
                    type="button"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}

            <div className="form-field">
              <label htmlFor="bom-notes">Assembly notes</label>
              <textarea
                defaultValue={existingBom?.notes ?? ""}
                disabled={isSubmitting}
                id="bom-notes"
                maxLength={1000}
                name="notes"
                placeholder="Production instructions or tolerances..."
                rows={2}
              />
            </div>

            {error && (
              <p className="customer-page-error" role="alert">
                {error}
              </p>
            )}

            <div className="customer-dialog-actions">
              <button
                className="customer-secondary-button"
                disabled={isSubmitting}
                onClick={onClose}
                type="button"
              >
                Cancel
              </button>
              <button
                className="customer-primary-button"
                disabled={isSubmitting}
                type="submit"
              >
                {isSubmitting ? "Saving..." : "Save BOM"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
