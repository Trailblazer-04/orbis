"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  assignProductionResourcesAction,
  deleteMachineAction,
  deleteWorkerAction,
  saveMachineAction,
  saveWorkerAction,
} from "@/app/dashboard/workforce-machines/actions";
import type {
  MachineRecord,
  MachineStatus,
  ProductionOrder,
  ProductionWorkerRecord,
} from "@/lib/validations/manufacturing";

type TeamMemberOption = {
  userId: string;
  name: string;
};

type WorkforceMachinesManagementProps = {
  canManage: boolean;
  loadError: string | null;
  machines: MachineRecord[];
  workers: ProductionWorkerRecord[];
  activeOrders: ProductionOrder[];
  teamMembers: TeamMemberOption[];
};

type ConflictItem = {
  id: string;
  severity: "danger" | "warning";
  title: string;
  detail: string;
};

const machineStatusLabels: Record<MachineStatus, string> = {
  available: "Available",
  in_use: "In Use",
  maintenance: "Maintenance",
  offline: "Offline",
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string | null) {
  if (!value) {
    return "—";
  }
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function windowsOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
) {
  return aStart <= bEnd && bStart <= aEnd;
}

export function WorkforceMachinesManagement({
  canManage,
  loadError,
  machines,
  workers,
  activeOrders,
  teamMembers,
}: WorkforceMachinesManagementProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<
    "schedule" | "machines" | "workers"
  >("schedule");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [machineModal, setMachineModal] = useState<{
    open: boolean;
    editing: MachineRecord | null;
  }>({ open: false, editing: null });
  const [mName, setMName] = useState("");
  const [mCode, setMCode] = useState("");
  const [mWorkCenter, setMWorkCenter] = useState("");
  const [mStatus, setMStatus] = useState<MachineStatus>("available");
  const [mHourlyCost, setMHourlyCost] = useState("0");
  const [mNotes, setMNotes] = useState("");

  const [workerModal, setWorkerModal] = useState<{
    open: boolean;
    editing: ProductionWorkerRecord | null;
  }>({ open: false, editing: null });
  const [wUserId, setWUserId] = useState("");
  const [wFullName, setWFullName] = useState("");
  const [wRoleTitle, setWRoleTitle] = useState("Production Operator");
  const [wShift, setWShift] = useState("Day Shift");
  const [wHourlyRate, setWHourlyRate] = useState("0");
  const [wIsActive, setWIsActive] = useState(true);
  const [wResponsibilities, setWResponsibilities] = useState("");

  const [assignOrder, setAssignOrder] = useState<ProductionOrder | null>(null);
  const [aMachineId, setAMachineId] = useState("");
  const [aWorkerId, setAWorkerId] = useState("");
  const [aScheduledDate, setAScheduledDate] = useState("");

  const machineById = useMemo(
    () => new Map(machines.map((m) => [m.id, m])),
    [machines],
  );
  const workerById = useMemo(
    () => new Map(workers.map((w) => [w.id, w])),
    [workers],
  );

  const { conflicts, orderConflictIds, machineLoad, workerLoad } = useMemo(() => {
    const items: ConflictItem[] = [];
    const flaggedOrders = new Set<string>();
    const mLoad = new Map<string, number>();
    const wLoad = new Map<string, number>();

    for (const order of activeOrders) {
      if (order.machine_id) {
        mLoad.set(order.machine_id, (mLoad.get(order.machine_id) ?? 0) + 1);
      }
      if (order.worker_id) {
        wLoad.set(order.worker_id, (wLoad.get(order.worker_id) ?? 0) + 1);
      }
    }

    for (let i = 0; i < activeOrders.length; i += 1) {
      const a = activeOrders[i];
      const aStart = a.scheduled_date ?? a.deadline;
      const aEnd = a.deadline;

      if (a.machine_id) {
        const machine = machineById.get(a.machine_id);
        if (
          machine &&
          (machine.status === "maintenance" || machine.status === "offline")
        ) {
          flaggedOrders.add(a.id);
          items.push({
            id: `machine-down-${a.id}`,
            severity: "danger",
            title: `Machine unavailable: ${machine.name}`,
            detail: `${a.order_number} (${a.product_name}) is assigned to ${machine.name}, which is currently ${machineStatusLabels[machine.status].toLowerCase()}.`,
          });
        }
      } else {
        items.push({
          id: `unassigned-machine-${a.id}`,
          severity: "warning",
          title: `No machine assigned to ${a.order_number}`,
          detail: `${a.product_name} (${a.quantity_to_produce} units) due ${formatDate(a.deadline)} has no machine scheduled.`,
        });
      }

      if (!a.worker_id) {
        items.push({
          id: `unassigned-worker-${a.id}`,
          severity: "warning",
          title: `No worker assigned to ${a.order_number}`,
          detail: `${a.product_name} (${a.quantity_to_produce} units) due ${formatDate(a.deadline)} has no operator assigned.`,
        });
      }

      for (let j = i + 1; j < activeOrders.length; j += 1) {
        const b = activeOrders[j];
        const bStart = b.scheduled_date ?? b.deadline;
        const bEnd = b.deadline;

        if (!windowsOverlap(aStart, aEnd, bStart, bEnd)) {
          continue;
        }

        if (a.machine_id && a.machine_id === b.machine_id) {
          const machine = machineById.get(a.machine_id);
          flaggedOrders.add(a.id);
          flaggedOrders.add(b.id);
          items.push({
            id: `machine-overlap-${a.id}-${b.id}`,
            severity: "danger",
            title: `Machine scheduling conflict: ${machine?.name ?? "Machine"}`,
            detail: `${a.order_number} and ${b.order_number} overlap between ${formatDate(aStart)} and ${formatDate(aEnd)}.`,
          });
        }

        if (a.worker_id && a.worker_id === b.worker_id) {
          const worker = workerById.get(a.worker_id);
          flaggedOrders.add(a.id);
          flaggedOrders.add(b.id);
          items.push({
            id: `worker-overlap-${a.id}-${b.id}`,
            severity: "warning",
            title: `Worker double-booked: ${worker?.fullName ?? "Operator"}`,
            detail: `${a.order_number} and ${b.order_number} overlap between ${formatDate(aStart)} and ${formatDate(aEnd)}.`,
          });
        }
      }
    }

    return {
      conflicts: items,
      orderConflictIds: flaggedOrders,
      machineLoad: mLoad,
      workerLoad: wLoad,
    };
  }, [activeOrders, machineById, workerById]);

  const metrics = useMemo(() => {
    const activeWorkers = workers.filter((w) => w.isActive).length;
    const operationalMachines = machines.filter(
      (m) => m.status === "available" || m.status === "in_use",
    );
    const inUseMachines = machines.filter((m) => m.status === "in_use").length;
    const utilization =
      operationalMachines.length > 0
        ? Math.round((inUseMachines / operationalMachines.length) * 100)
        : 0;

    return {
      activeWorkers,
      totalWorkers: workers.length,
      availableMachines: machines.filter((m) => m.status === "available").length,
      totalMachines: machines.length,
      utilization,
      conflictCount: conflicts.length,
    };
  }, [conflicts.length, machines, workers]);

  function openMachineModal(editing: MachineRecord | null) {
    setFeedback(null);
    setMachineModal({ open: true, editing });
    setMName(editing?.name ?? "");
    setMCode(editing?.code ?? "");
    setMWorkCenter(editing?.workCenter ?? "");
    setMStatus(editing?.status ?? "available");
    setMHourlyCost(editing ? String(editing.hourlyOperatingCost) : "0");
    setMNotes(editing?.notes ?? "");
  }

  function openWorkerModal(editing: ProductionWorkerRecord | null) {
    setFeedback(null);
    setWorkerModal({ open: true, editing });
    setWUserId(editing?.userId ?? "");
    setWFullName(editing?.fullName ?? "");
    setWRoleTitle(editing?.roleTitle ?? "Production Operator");
    setWShift(editing?.shift ?? "Day Shift");
    setWHourlyRate(editing ? String(editing.hourlyRate) : "0");
    setWIsActive(editing?.isActive ?? true);
    setWResponsibilities(editing?.responsibilities ?? "");
  }

  function openAssignModal(order: ProductionOrder) {
    setFeedback(null);
    setAssignOrder(order);
    setAMachineId(order.machine_id ?? "");
    setAWorkerId(order.worker_id ?? "");
    setAScheduledDate(order.scheduled_date ?? order.deadline);
  }

  function handleSaveMachine(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    if (machineModal.editing) {
      formData.set("machineId", machineModal.editing.id);
    }
    formData.set("name", mName);
    formData.set("code", mCode);
    formData.set("workCenter", mWorkCenter);
    formData.set("status", mStatus);
    formData.set("hourlyOperatingCost", mHourlyCost);
    formData.set("notes", mNotes);

    startTransition(async () => {
      const result = await saveMachineAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setMachineModal({ open: false, editing: null });
      setFeedback({
        type: "success",
        message: result.message ?? "Machine saved.",
      });
      router.refresh();
    });
  }

  function handleDeleteMachine(machineId: string) {
    setFeedback(null);
    startTransition(async () => {
      const result = await deleteMachineAction(machineId);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setFeedback({
        type: "success",
        message: result.message ?? "Machine removed.",
      });
      router.refresh();
    });
  }

  function handleSaveWorker(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    if (workerModal.editing) {
      formData.set("workerId", workerModal.editing.id);
    }
    formData.set("userId", wUserId);
    formData.set("fullName", wFullName);
    formData.set("roleTitle", wRoleTitle);
    formData.set("shift", wShift);
    formData.set("hourlyRate", wHourlyRate);
    formData.set("isActive", String(wIsActive));
    formData.set("responsibilities", wResponsibilities);

    startTransition(async () => {
      const result = await saveWorkerAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setWorkerModal({ open: false, editing: null });
      setFeedback({
        type: "success",
        message: result.message ?? "Worker saved.",
      });
      router.refresh();
    });
  }

  function handleDeleteWorker(workerId: string) {
    setFeedback(null);
    startTransition(async () => {
      const result = await deleteWorkerAction(workerId);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setFeedback({
        type: "success",
        message: result.message ?? "Worker removed.",
      });
      router.refresh();
    });
  }

  function handleAssignResources(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!assignOrder) {
      return;
    }
    const formData = new FormData();
    formData.set("orderId", assignOrder.id);
    formData.set("machineId", aMachineId);
    formData.set("workerId", aWorkerId);
    formData.set("scheduledDate", aScheduledDate);

    startTransition(async () => {
      const result = await assignProductionResourcesAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setAssignOrder(null);
      setFeedback({
        type: "success",
        message: result.message ?? "Resources assigned.",
      });
      router.refresh();
    });
  }

  return (
    <div className="settings-page">
      <div className="service-page-header">
        <div>
          <p className="eyebrow">Manufacturing Operations</p>
          <h1 className="settings-title">Workforce & Machine Management</h1>
          <p className="settings-subtitle">
            Manage shop-floor operators, monitor machine availability and
            utilization, and resolve scheduling conflicts or bottlenecks.
          </p>
        </div>
        {canManage ? (
          <div className="customers-filters">
            <button
              className="customer-secondary-button"
              onClick={() => openWorkerModal(null)}
              type="button"
            >
              + Add Worker
            </button>
            <button
              className="customer-primary-button"
              onClick={() => openMachineModal(null)}
              type="button"
            >
              + Add Machine
            </button>
          </div>
        ) : null}
      </div>

      {loadError ? (
        <div className="settings-alert settings-alert-error" role="alert">
          {loadError}
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`settings-alert ${
            feedback.type === "error"
              ? "settings-alert-error"
              : "settings-alert-success"
          }`}
          role="status"
        >
          {feedback.message}
        </div>
      ) : null}

      <section
        className="service-summary-strip"
        aria-label="Workforce and machine metrics"
      >
        <article className="service-summary-card">
          <span>Active workers</span>
          <strong>
            {metrics.activeWorkers} / {metrics.totalWorkers}
          </strong>
        </article>
        <article className="service-summary-card">
          <span>Available machines</span>
          <strong>
            {metrics.availableMachines} / {metrics.totalMachines}
          </strong>
        </article>
        <article className="service-summary-card">
          <span>Machine utilization</span>
          <strong>{metrics.utilization}%</strong>
        </article>
        <article className="service-summary-card">
          <span>Conflicts & bottlenecks</span>
          <strong>{metrics.conflictCount}</strong>
        </article>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Scheduling Conflicts & Bottlenecks</h2>
            <p className="settings-card-subtitle">
              Real-time check across planned and in-progress production orders.
            </p>
          </div>
        </div>
        {conflicts.length === 0 ? (
          <div className="empty-state">
            <p>No scheduling conflicts or machine bottlenecks detected.</p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Issue</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {conflicts.map((conflict) => (
                  <tr key={conflict.id}>
                    <td>
                      <span
                        className={`status-badge ${
                          conflict.severity === "danger"
                            ? "status-badge-danger"
                            : "status-badge-warning"
                        }`}
                      >
                        {conflict.severity === "danger" ? "Conflict" : "Warning"}
                      </span>
                    </td>
                    <td>
                      <strong>{conflict.title}</strong>
                    </td>
                    <td>{conflict.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="customers-filters" role="tablist">
        <button
          aria-selected={activeTab === "schedule"}
          className={
            activeTab === "schedule"
              ? "customer-primary-button"
              : "customer-secondary-button"
          }
          onClick={() => setActiveTab("schedule")}
          role="tab"
          type="button"
        >
          Production Schedule ({activeOrders.length})
        </button>
        <button
          aria-selected={activeTab === "machines"}
          className={
            activeTab === "machines"
              ? "customer-primary-button"
              : "customer-secondary-button"
          }
          onClick={() => setActiveTab("machines")}
          role="tab"
          type="button"
        >
          Machines ({machines.length})
        </button>
        <button
          aria-selected={activeTab === "workers"}
          className={
            activeTab === "workers"
              ? "customer-primary-button"
              : "customer-secondary-button"
          }
          onClick={() => setActiveTab("workers")}
          role="tab"
          type="button"
        >
          Workers ({workers.length})
        </button>
      </div>

      {activeTab === "schedule" ? (
        <section className="customers-card">
          <div className="customers-card-header">
            <div>
              <h2>Active & Planned Production Schedule</h2>
              <p className="settings-card-subtitle">
                Assign machines, operators, and start dates to active orders.
              </p>
            </div>
          </div>

          {activeOrders.length === 0 ? (
            <div className="empty-state">
              <p>No planned or in-progress production orders found.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Order #</th>
                    <th>Product</th>
                    <th>Schedule Window</th>
                    <th>Assigned Machine</th>
                    <th>Assigned Worker</th>
                    <th>Status</th>
                    <th className="team-actions-col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {activeOrders.map((order) => {
                    const machine = order.machine_id
                      ? machineById.get(order.machine_id)
                      : null;
                    const worker = order.worker_id
                      ? workerById.get(order.worker_id)
                      : null;
                    const hasConflict = orderConflictIds.has(order.id);
                    return (
                      <tr key={order.id}>
                        <td>
                          <strong>{order.order_number}</strong>
                          {hasConflict ? (
                            <div className="table-subtext">Conflict flagged</div>
                          ) : null}
                        </td>
                        <td>
                          <div>{order.product_name}</div>
                          <div className="table-subtext">
                            Qty: {order.quantity_to_produce}
                          </div>
                        </td>
                        <td>
                          {formatDate(order.scheduled_date ?? order.deadline)} →{" "}
                          {formatDate(order.deadline)}
                        </td>
                        <td>
                          {machine ? (
                            <div>
                              <div>{machine.name}</div>
                              <div className="table-subtext">
                                {machine.code} · {machineStatusLabels[machine.status]}
                              </div>
                            </div>
                          ) : (
                            <span className="table-subtext">Unassigned</span>
                          )}
                        </td>
                        <td>
                          {worker ? (
                            <div>
                              <div>{worker.fullName}</div>
                              <div className="table-subtext">
                                {worker.roleTitle} · {worker.shift}
                              </div>
                            </div>
                          ) : (
                            <span className="table-subtext">Unassigned</span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`status-badge ${
                              order.status === "in_progress"
                                ? "status-badge-warning"
                                : "status-badge-neutral"
                            }`}
                          >
                            {order.status === "in_progress"
                              ? "In Progress"
                              : "Planned"}
                          </span>
                        </td>
                        <td className="team-actions-col">
                          {canManage ? (
                            <button
                              className="customer-primary-button"
                              onClick={() => openAssignModal(order)}
                              type="button"
                            >
                              Assign
                            </button>
                          ) : (
                            <span className="table-subtext">View only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {activeTab === "machines" ? (
        <section className="customers-card">
          <div className="customers-card-header">
            <div>
              <h2>Machines & Equipment</h2>
              <p className="settings-card-subtitle">
                Monitor machine availability, hourly operating cost, and queued
                production load.
              </p>
            </div>
          </div>

          {machines.length === 0 ? (
            <div className="empty-state">
              <p>No machines added yet. Add a machine to start scheduling.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Machine</th>
                    <th>Work Center</th>
                    <th>Status</th>
                    <th>Hourly Cost</th>
                    <th>Assigned Orders</th>
                    <th className="team-actions-col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {machines.map((machine) => (
                    <tr key={machine.id}>
                      <td>
                        <strong>{machine.code}</strong>
                      </td>
                      <td>
                        <div>{machine.name}</div>
                        {machine.notes ? (
                          <div className="table-subtext">{machine.notes}</div>
                        ) : null}
                      </td>
                      <td>{machine.workCenter ?? "—"}</td>
                      <td>
                        <span
                          className={`status-badge ${
                            machine.status === "available"
                              ? "status-badge-success"
                              : machine.status === "in_use"
                                ? "status-badge-warning"
                                : "status-badge-danger"
                          }`}
                        >
                          {machineStatusLabels[machine.status]}
                        </span>
                      </td>
                      <td>{formatCurrency(machine.hourlyOperatingCost)}/hr</td>
                      <td>{machineLoad.get(machine.id) ?? 0}</td>
                      <td className="team-actions-col">
                        {canManage ? (
                          <div className="customers-filters">
                            <button
                              className="customer-secondary-button"
                              disabled={isPending}
                              onClick={() => openMachineModal(machine)}
                              type="button"
                            >
                              Edit
                            </button>
                            <button
                              className="customer-danger-button"
                              disabled={isPending}
                              onClick={() => handleDeleteMachine(machine.id)}
                              type="button"
                            >
                              Delete
                            </button>
                          </div>
                        ) : (
                          <span className="table-subtext">View only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {activeTab === "workers" ? (
        <section className="customers-card">
          <div className="customers-card-header">
            <div>
              <h2>Production Workers</h2>
              <p className="settings-card-subtitle">
                Track operator roles, shifts, hourly labor rates, and shop-floor
                responsibilities.
              </p>
            </div>
          </div>

          {workers.length === 0 ? (
            <div className="empty-state">
              <p>No production workers added yet.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Worker</th>
                    <th>Role</th>
                    <th>Shift</th>
                    <th>Hourly Rate</th>
                    <th>Active Orders</th>
                    <th>Status</th>
                    <th>Responsibilities</th>
                    <th className="team-actions-col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {workers.map((worker) => (
                    <tr key={worker.id}>
                      <td>
                        <strong>{worker.fullName}</strong>
                      </td>
                      <td>{worker.roleTitle}</td>
                      <td>{worker.shift}</td>
                      <td>{formatCurrency(worker.hourlyRate)}/hr</td>
                      <td>{workerLoad.get(worker.id) ?? 0}</td>
                      <td>
                        <span
                          className={`status-badge ${
                            worker.isActive
                              ? "status-badge-success"
                              : "status-badge-neutral"
                          }`}
                        >
                          {worker.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>{worker.responsibilities ?? "—"}</td>
                      <td className="team-actions-col">
                        {canManage ? (
                          <div className="customers-filters">
                            <button
                              className="customer-secondary-button"
                              disabled={isPending}
                              onClick={() => openWorkerModal(worker)}
                              type="button"
                            >
                              Edit
                            </button>
                            <button
                              className="customer-danger-button"
                              disabled={isPending}
                              onClick={() => handleDeleteWorker(worker.id)}
                              type="button"
                            >
                              Delete
                            </button>
                          </div>
                        ) : (
                          <span className="table-subtext">View only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {machineModal.open ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>{machineModal.editing ? "Edit Machine" : "Add Machine"}</h2>
                <p className="settings-card-subtitle">
                  Configure equipment status and hourly operating cost.
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setMachineModal({ open: false, editing: null })}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleSaveMachine}>
              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Machine name</span>
                  <input
                    onChange={(event) => setMName(event.target.value)}
                    placeholder="CNC Mill #1"
                    required
                    type="text"
                    value={mName}
                  />
                </label>
                <label className="form-field">
                  <span>Machine code</span>
                  <input
                    onChange={(event) => setMCode(event.target.value)}
                    placeholder="CNC-01"
                    required
                    type="text"
                    value={mCode}
                  />
                </label>
              </div>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Work center</span>
                  <input
                    onChange={(event) => setMWorkCenter(event.target.value)}
                    placeholder="Machining Bay A"
                    type="text"
                    value={mWorkCenter}
                  />
                </label>
                <label className="form-field">
                  <span>Status</span>
                  <select
                    onChange={(event) =>
                      setMStatus(event.target.value as MachineStatus)
                    }
                    value={mStatus}
                  >
                    <option value="available">Available</option>
                    <option value="in_use">In Use</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="offline">Offline</option>
                  </select>
                </label>
              </div>

              <label className="form-field">
                <span>Hourly operating cost (USD)</span>
                <input
                  min={0}
                  onChange={(event) => setMHourlyCost(event.target.value)}
                  required
                  step="0.01"
                  type="number"
                  value={mHourlyCost}
                />
              </label>

              <label className="form-field">
                <span>Notes</span>
                <textarea
                  onChange={(event) => setMNotes(event.target.value)}
                  placeholder="Maintenance schedule, capacity, tooling notes..."
                  rows={2}
                  value={mNotes}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() =>
                    setMachineModal({ open: false, editing: null })
                  }
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Saving..." : "Save Machine"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {workerModal.open ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>{workerModal.editing ? "Edit Worker" : "Add Worker"}</h2>
                <p className="settings-card-subtitle">
                  Track production staff, hourly labor rates, and shifts.
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setWorkerModal({ open: false, editing: null })}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleSaveWorker}>
              <label className="form-field">
                <span>Link workspace member (optional)</span>
                <select
                  onChange={(event) => {
                    const selected = teamMembers.find(
                      (m) => m.userId === event.target.value,
                    );
                    setWUserId(event.target.value);
                    if (selected && !wFullName.trim()) {
                      setWFullName(selected.name);
                    }
                  }}
                  value={wUserId}
                >
                  <option value="">Not linked to a user account</option>
                  {teamMembers.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Full name</span>
                  <input
                    onChange={(event) => setWFullName(event.target.value)}
                    placeholder="Alex Rivera"
                    required
                    type="text"
                    value={wFullName}
                  />
                </label>
                <label className="form-field">
                  <span>Role title</span>
                  <input
                    onChange={(event) => setWRoleTitle(event.target.value)}
                    placeholder="CNC Operator"
                    required
                    type="text"
                    value={wRoleTitle}
                  />
                </label>
              </div>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Shift</span>
                  <select
                    onChange={(event) => setWShift(event.target.value)}
                    value={wShift}
                  >
                    <option value="Day Shift">Day Shift</option>
                    <option value="Evening Shift">Evening Shift</option>
                    <option value="Night Shift">Night Shift</option>
                    <option value="Flexible">Flexible</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>Hourly rate (USD)</span>
                  <input
                    min={0}
                    onChange={(event) => setWHourlyRate(event.target.value)}
                    required
                    step="0.01"
                    type="number"
                    value={wHourlyRate}
                  />
                </label>
              </div>

              <label className="form-field">
                <span>Status</span>
                <select
                  onChange={(event) =>
                    setWIsActive(event.target.value === "true")
                  }
                  value={String(wIsActive)}
                >
                  <option value="true">Active</option>
                  <option value="false">Inactive</option>
                </select>
              </label>

              <label className="form-field">
                <span>Responsibilities</span>
                <textarea
                  onChange={(event) => setWResponsibilities(event.target.value)}
                  placeholder="Machine setup, quality checks, packaging..."
                  rows={2}
                  value={wResponsibilities}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setWorkerModal({ open: false, editing: null })}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Saving..." : "Save Worker"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {assignOrder ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>Assign Resources · {assignOrder.order_number}</h2>
                <p className="settings-card-subtitle">
                  {assignOrder.product_name} ({assignOrder.quantity_to_produce}{" "}
                  units · Due {formatDate(assignOrder.deadline)})
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setAssignOrder(null)}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleAssignResources}>
              <label className="form-field">
                <span>Machine</span>
                <select
                  onChange={(event) => setAMachineId(event.target.value)}
                  value={aMachineId}
                >
                  <option value="">Unassigned</option>
                  {machines.map((machine) => (
                    <option key={machine.id} value={machine.id}>
                      {machine.name} ({machine.code}) —{" "}
                      {machineStatusLabels[machine.status]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>Production worker</span>
                <select
                  onChange={(event) => setAWorkerId(event.target.value)}
                  value={aWorkerId}
                >
                  <option value="">Unassigned</option>
                  {workers
                    .filter((w) => w.isActive)
                    .map((worker) => (
                      <option key={worker.id} value={worker.id}>
                        {worker.fullName} ({worker.roleTitle} · {worker.shift})
                      </option>
                    ))}
                </select>
              </label>

              <label className="form-field">
                <span>Scheduled start date</span>
                <input
                  onChange={(event) => setAScheduledDate(event.target.value)}
                  type="date"
                  value={aScheduledDate}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setAssignOrder(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Assigning..." : "Save Assignment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
