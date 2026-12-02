import { useEffect, useState } from "react";
import {
  AlertTriangle,
  LoaderCircle,
  LogOut,
  MonitorSmartphone,
  Pencil,
  ShieldOff,
} from "lucide-react";
import {
  listDevices,
  logoutDevice,
  renameDevice,
  revokeDevice,
} from "./profileApi.js";
import Icon from "../../components/Icon.jsx";
import { formatDateTime } from "../../utils/time.js";
import "../../styles/registration.css";

export default function DeviceManager({ sessionToken, onCurrentDeviceRevoked }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deviceError, setDeviceError] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState(null);
  const [revoking, setRevoking] = useState(false);
  const [signingOutId, setSigningOutId] = useState(null);
  const [signedOutIds, setSignedOutIds] = useState([]);

  useEffect(() => {
    let cancelled = false;

    async function loadDevices() {
      setLoading(true);
      setDeviceError("");

      try {
        const result = await listDevices(sessionToken);
        if (!cancelled) setDevices(result.devices);
      } catch {
        if (!cancelled) setDeviceError("Could not load devices.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadDevices();

    return () => {
      cancelled = true;
    };
  }, [sessionToken]);

  function startRename(device) {
    setEditingId(device.device_id);
    setNewName(device.device_name);
    setConfirmRevokeId(null);
    setDeviceError("");
  }

  async function handleRename(event) {
    event.preventDefault();

    const name = newName.trim();
    if (!name || saving) return;

    setSaving(true);
    setDeviceError("");

    try {
      const result = await renameDevice(sessionToken, editingId, name);

      setDevices((current) =>
        current.map((device) =>
          device.device_id === result.device_id
            ? { ...device, device_name: result.device_name }
            : device,
        ),
      );

      setEditingId(null);
      setNewName("");
    } catch {
      setDeviceError("Could not rename the device. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRevoke(deviceId) {
    if (revoking) return;

    setRevoking(true);
    setDeviceError("");

    try {
      const result = await revokeDevice(sessionToken, deviceId);

      if (result.was_current) {
        onCurrentDeviceRevoked();
        return;
      }

      setDevices((current) =>
        current.map((device) =>
          device.device_id === deviceId
            ? { ...device, revoked_at: "Revoked" }
            : device,
        ),
      );

      setConfirmRevokeId(null);
    } catch {
      setDeviceError(
        "Could not confirm revocation. Refresh the page and check the device list.",
      );
    } finally {
      setRevoking(false);
    }
  }

  async function handleSignOut(deviceId) {
    if (signingOutId) return;

    setSigningOutId(deviceId);
    setDeviceError("");

    try {
      const result = await logoutDevice(sessionToken, deviceId);

      if (result.was_current) {
        onCurrentDeviceRevoked();
        return;
      }

      setDevices((current) =>
        current.map((device) =>
          device.device_id === deviceId
            ? { ...device, is_signed_in: false }
            : device,
        ),
      );
      setSignedOutIds((current) =>
        current.includes(deviceId) ? current : [...current, deviceId],
      );
    } catch (error) {
      setDeviceError(error.message || "Could not sign out that device.");
    } finally {
      setSigningOutId(null);
    }
  }

  return (
    <section className="device-list profile-device-list">
      <div className="section-header">
        <span className="section-icon"><Icon icon={MonitorSmartphone} size={18} /></span>
        <h3>Your devices</h3>
      </div>

      {loading && <p><Icon icon={LoaderCircle} size={15} className="spin" /> Loading devices...</p>}
      {deviceError && <p className="registration-notice" role="alert">{deviceError}</p>}

      {!loading && !deviceError && devices.length === 0 && (
        <p>No devices found.</p>
      )}

      {devices.map((device) => (
        <div className="device-card" key={device.device_id}>
          <strong>
            {device.device_name}
            {device.is_current ? " (this device)" : ""}
          </strong>
          <div className="device-meta">
            <span className={`status-pill ${device.revoked_at ? "revoked" : "active"}`}>
              {device.revoked_at ? "Revoked" : "Active"}
            </span>
            <span>Added {formatDateTime(device.created_at) || "unknown"}</span>
            <span>
              {device.last_activity_at
                ? `Last active ${formatDateTime(device.last_activity_at)}`
                : "No activity recorded"}
            </span>
          </div>

            {!device.revoked_at && (
              <div className="device-meta">
                {(device.is_signed_in === false || signedOutIds.includes(device.device_id)) ? (
                  <span className="status-pill signed-out">Signed out</span>
                ) : (
                  <span className="status-pill active">Signed in</span>
                )}
              </div>
            )}

            {editingId === device.device_id ? (
            <form className="registration-form" onSubmit={handleRename}>
              <label htmlFor={`name-${device.device_id}`}>New name</label>
              <input
                id={`name-${device.device_id}`}
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                maxLength={100}
                required
              />
              <div className="button-row">
                <button type="submit" disabled={saving || !newName.trim()}>
                  {saving ? <><Icon icon={LoaderCircle} size={15} className="spin" /> Saving...</> : "Save"}
                </button>
                <button type="button" className="secondary" disabled={saving} onClick={() => setEditingId(null)}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            !device.revoked_at && (
              <div className="button-row">
                <button type="button" className="secondary" disabled={saving || revoking} onClick={() => startRename(device)}>
                  <Icon icon={Pencil} size={15} /> Rename
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={
                    saving ||
                    revoking ||
                    signingOutId === device.device_id ||
                    device.is_signed_in === false ||
                    signedOutIds.includes(device.device_id)
                  }
                  onClick={() => handleSignOut(device.device_id)}
                >
                  <Icon icon={LogOut} size={15} />{" "}
                  {signingOutId === device.device_id
                    ? "Logging out..."
                    : device.is_signed_in === false || signedOutIds.includes(device.device_id)
                      ? "Signed out"
                      : "Log out"}
                </button>
                {confirmRevokeId !== device.device_id && (
                  <button
                    type="button"
                    className="secondary danger"
                    disabled={saving || revoking}
                    onClick={() => {
                      setEditingId(null);
                      setConfirmRevokeId(device.device_id);
                      setDeviceError("");
                    }}
                  >
                    <Icon icon={ShieldOff} size={15} /> Revoke
                  </button>
                )}
              </div>
            )
          )}

          {!device.revoked_at && confirmRevokeId === device.device_id && (
            <div className="registration-form">
              <p className="warning">
                <Icon icon={AlertTriangle} size={16} />
                <span>Revoke this device? It will lose access, but data already copied to it cannot be erased remotely.</span>
              </p>
              <div className="button-row">
                <button type="button" className="danger" disabled={revoking} onClick={() => handleRevoke(device.device_id)}>
                  {revoking ? <><Icon icon={LoaderCircle} size={15} className="spin" /> Revoking...</> : "Confirm revoke"}
                </button>
                <button type="button" className="secondary" disabled={revoking} onClick={() => setConfirmRevokeId(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}