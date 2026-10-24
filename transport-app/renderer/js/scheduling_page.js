// scheduling_page.js
window.initScheduling_page = function () {
  console.log("Scheduling Page initialized");

  // Clean up previous realtime listener
  if (window._schedulingRealtimeUnsub) {
    window._schedulingRealtimeUnsub();
    window._schedulingRealtimeUnsub = null;
  }

  // --------------------
  // DOM Elements
  // --------------------
  const tripsContainer = document.getElementById("tripsContainer");
  const tripDetails = document.getElementById("tripDetails");
  const searchInput = document.getElementById("searchInput");
  const currentDate = document.getElementById("current-date");
  const newTripBtn = document.getElementById("newTripBtn");
  const modal = document.getElementById("newTripModal");
  const closeModalBtn = modal?.querySelector(".close-modal");
  const newTripForm = document.getElementById("newTripForm");

  const inputs = {
    tripNumber: document.getElementById("tripNumberInput"),
    driver: document.getElementById("driverSelect"),
    vehicle: document.getElementById("vehicleSelect"),
    customerNumber: document.getElementById("customerNumberInput"),
    pickupLocation: document.getElementById("pickupLocationInput"),
    deliveryLocation: document.getElementById("deliveryLocationInput"),
    pickupTime: document.getElementById("pickupTimeInput"),
    deliveryTime: document.getElementById("deliveryTimeInput"),
    cargo: document.getElementById("cargoInput"),
    status: document.getElementById("status"),
  };

  const driverInfo = document.getElementById("driverInfo");
  const vehicleInfo = document.getElementById("vehicleInfo");
  const clientSelect = document.getElementById("clientSelect");
  const clientInfo = document.getElementById("clientInfo");

  // --------------------
  // State
  // --------------------
  let trips = [];
  let rentals = [];
  let employees = [];
  let vehicles = [];
  let clients = [];

  let driversMap = {};
  let vehiclesMap = {};
  let clientsMap = {};
  let selectedTripId = null;
  let editingTripId = null;
  let selectedService = null; // { type: 'hauling' | 'rental', id: any }
  let currentServiceFilter = "all"; // 'all' | 'hauling' | 'rental'

  // --------------------
  // Utility Functions
  // --------------------
  const getStatusClass = (status) => {
    switch ((status || "").toLowerCase()) {
      case "scheduled":
        return "status-scheduled";
      case "in transit":
      case "in-transit":
        return "status-in-transit";
      case "completed":
        return "status-completed";
      case "delayed":
        return "status-delayed";
      default:
        return "";
    }
  };

  const getRentalStatusClass = (status) => {
    switch ((status || "").toLowerCase()) {
      case "active":
        return "status-in-transit";
      case "reserved":
      case "pending":
        return "status-scheduled";
      case "completed":
      case "returned":
        return "status-completed";
      case "overdue":
      case "cancelled":
        return "status-delayed";
      default:
        return "status-scheduled";
    }
  };

  const formatDateTime = (dt) =>
    dt
      ? new Date(dt).toLocaleString("en-US", {
          dateStyle: "medium",
          timeStyle: "short",
        })
      : "N/A";

  const showDriverInfo = () => {
    const selected = inputs.driver.options[inputs.driver.selectedIndex];
    if (!selected?.value) return (driverInfo.innerHTML = "");

    driverInfo.innerHTML = `
      <strong>Driver Details:</strong><br>
      Name: ${selected.textContent.replace("(Unavailable)", "")}<br>
      Contact: ${selected.dataset.contact || "N/A"}<br>
      Status: ${
        selected.disabled
          ? '<span style="color:#dc2626;">Unavailable</span>'
          : '<span style="color:#16a34a;">Available</span>'
      }
    `;
  };

  const showVehicleInfo = () => {
    const selected = inputs.vehicle.options[inputs.vehicle.selectedIndex];
    if (!selected?.value) return (vehicleInfo.innerHTML = "");

    vehicleInfo.innerHTML = `
      <strong>Vehicle Details:</strong><br>
      Type: ${selected.dataset.type || "N/A"}<br>
      Capacity: ${selected.dataset.capacity || "N/A"}<br>
      Status: ${
        selected.disabled
          ? '<span style="color:#dc2626;">In Use</span>'
          : '<span style="color:#16a34a;">Available</span>'
      }
    `;
  };

  const showClientInfo = () => {
    const selected = clientSelect.options[clientSelect.selectedIndex];
    if (!selected?.value) return (clientInfo.innerHTML = "");

    const c = clientsMap[selected.value];
    if (!c) return (clientInfo.innerHTML = "");

    clientInfo.innerHTML = `
      <strong>Client Details:</strong><br>
      Name: ${c.name}<br>
      Email: ${c.email || "N/A"}<br>
      Phone: ${c.phone || "N/A"}
    `;

    if (c.customer_number) {
      inputs.customerNumber.value = c.customer_number;
    }
  };

  // --------------------
  // Load Data
  // --------------------
  const loadResources = async () => {
    try {
      [vehicles, employees, trips, clients] = await Promise.all([
        window.api.getVehicles() || [],
        window.api.getEmployees() || [],
        window.api.getTrips() || [],
        window.api.getClients() || [],
      ]);

      // Map
      driversMap = {};
      employees.forEach((e) => (driversMap[e.id] = e));
      vehiclesMap = {};
      vehicles.forEach((v) => (vehiclesMap[v.id] = v));
      clientsMap = {};
      clients.forEach((c) => (clientsMap[c.id] = c));

      // Which driver/vehicle ids are in active trips?
      const busyDrivers = trips
        .filter((t) =>
          ["pending", "scheduled", "in transit", "in-transit", "inprogress"].includes(
            (t.status || "").toLowerCase()
          )
        )
        .map((t) => t.driver_id)
        .filter(Boolean);

      const busyVehicles = trips
        .filter((t) =>
          ["pending", "scheduled", "in transit", "in-transit", "inprogress"].includes(
            (t.status || "").toLowerCase()
          )
        )
        .map((t) => t.vehicle_id)
        .filter(Boolean);

      // Populate drivers — use employee.status too (we only use available/unavailable)
      inputs.driver.innerHTML = '<option value="">Select Driver</option>';
      employees
        .filter((e) => e.position?.toLowerCase() === "driver")
        .forEach((d) => {
          const empStatus = (d.status || "available").toLowerCase();
          const busy = busyDrivers.includes(d.id) || empStatus !== "available";
          const opt = document.createElement("option");
          opt.value = d.id;
          opt.textContent = `${d.full_name} ${busy ? "(Unavailable)" : ""} ${d.phone ? `(${d.phone})` : ""}`;
          opt.disabled = !!busy;
          opt.dataset.contact = d.phone || "";
          inputs.driver.appendChild(opt);
        });

      // Populate vehicles
      inputs.vehicle.innerHTML = '<option value="">Select Vehicle</option>';
      vehicles.forEach((v) => {
        const vehicleStatus = (v.status || "available").toLowerCase();
        const busy = busyVehicles.includes(v.id) || vehicleStatus === "in-use";
        const opt = document.createElement("option");
        opt.value = v.id;
        opt.textContent = `${v.vehicle_type || "Vehicle"} — ${v.plate} ${busy ? "(In Use)" : ""}`;
        opt.disabled = !!busy;
        opt.dataset.type = v.vehicle_type || "";
        opt.dataset.capacity = v.capacity || "";
        inputs.vehicle.appendChild(opt);
      });

      // Populate clients
      clientSelect.innerHTML = '<option value="">Select Client</option>';
      clients.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = c.name;
        clientSelect.appendChild(opt);
      });
    } catch (err) {
      console.error("Failed to load resources:", err);
    }
  };

  // --------------------
  // Metrics & Filters
  // --------------------
  const filterAllBtn = document.getElementById("filterAllBtn");
  const filterHaulingBtn = document.getElementById("filterHaulingBtn");
  const filterRentalsBtn = document.getElementById("filterRentalsBtn");

  const updateMetrics = () => {
    const activeTripsCount = (trips || []).filter((t) =>
      ["in transit", "in-transit", "scheduled", "pending"].includes((t.status || "").toLowerCase())
    ).length;
    const activeRentalsCount = (rentals || []).filter((r) =>
      ["active", "reserved"].includes((r.rental_status || "").toLowerCase())
    ).length;
    const availableVehiclesCount = (vehicles || []).filter(
      (v) => (v.status || "").toLowerCase() === "available"
    ).length;
    const totalServicesCount = (trips || []).length + (rentals || []).length;

    const statTrips = document.getElementById("statActiveTrips");
    const statRentals = document.getElementById("statActiveRentals");
    const statVehicles = document.getElementById("statAvailableVehicles");
    const statTotal = document.getElementById("statTotalServices");

    if (statTrips) statTrips.textContent = activeTripsCount;
    if (statRentals) statRentals.textContent = activeRentalsCount;
    if (statVehicles) statVehicles.textContent = availableVehiclesCount;
    if (statTotal) statTotal.textContent = totalServicesCount;
  };

  const setFilter = (filter) => {
    currentServiceFilter = filter;
    [filterAllBtn, filterHaulingBtn, filterRentalsBtn].forEach((btn) =>
      btn?.classList.remove("active")
    );
    if (filter === "all") filterAllBtn?.classList.add("active");
    else if (filter === "hauling") filterHaulingBtn?.classList.add("active");
    else if (filter === "rental") filterRentalsBtn?.classList.add("active");
    renderServices(searchInput?.value || "");
  };

  filterAllBtn?.addEventListener("click", () => setFilter("all"));
  filterHaulingBtn?.addEventListener("click", () => setFilter("hauling"));
  filterRentalsBtn?.addEventListener("click", () => setFilter("rental"));

  const loadServices = async () => {
    try {
      const [fetchedTrips, fetchedRentals] = await Promise.all([
        window.api.getTrips ? window.api.getTrips() : Promise.resolve([]),
        window.api.rentals?.getAll ? window.api.rentals.getAll() : Promise.resolve([]),
      ]);
      trips = Array.isArray(fetchedTrips) ? fetchedTrips : [];
      rentals = Array.isArray(fetchedRentals) ? fetchedRentals : [];
      updateMetrics();
      renderServices(searchInput?.value || "");
    } catch (err) {
      console.error("Failed to load services:", err);
    }
  };
  const loadTrips = loadServices; // Alias for backward compatibility

  const loadTripNumber = async () => {
    const allTrips = await window.api.getTrips();
    // Generate from MAX existing trip number to prevent collision after deletions
    let maxNum = 0;
    (allTrips || []).forEach(t => {
      const match = String(t.trip_number || "").match(/TRP-(\d+)/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    });
    inputs.tripNumber.value = `TRP-${String(maxNum + 1).padStart(4, "0")}`;
  };

  const loadCustomerNumber = async () => {
    const allTrips = await window.api.getTrips();
    let maxNum = 0;
    (allTrips || []).forEach(t => {
      const match = String(t.customer_number || "").match(/CUS-(\d+)/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    });
    inputs.customerNumber.value = `CUS-${String(maxNum + 1).padStart(4, "0")}`;
  };

  // --------------------
  // Unified Rendering Logic
  // --------------------
  const renderServices = (filter = "") => {
    tripsContainer.innerHTML = "";
    const search = (filter || "").trim().toLowerCase();

    // Compile unified items
    let unifiedItems = [];

    if (currentServiceFilter === "all" || currentServiceFilter === "hauling") {
      trips.forEach((t) => {
        unifiedItems.push({
          _type: "hauling",
          id: t.id,
          code: t.trip_number || `TRP-${t.id}`,
          title: t.trip_number || "Hauling Dispatch",
          sub: `${driversMap[t.driver_id]?.full_name || "Unassigned Driver"} • ${vehiclesMap[t.vehicle_id]?.plate || "No Vehicle"}`,
          driverName: driversMap[t.driver_id]?.full_name || "",
          vehiclePlate: vehiclesMap[t.vehicle_id]?.plate || "",
          clientName: clientsMap[t.client_id]?.name || "",
          cargoOrDuration: t.cargo || "General Cargo",
          status: t.status || "Pending",
          statusClass: getStatusClass(t.status),
          date: t.pickup_time || t.created_at,
          raw: t,
        });
      });
    }

    if (currentServiceFilter === "all" || currentServiceFilter === "rental") {
      rentals.forEach((r) => {
        const clientName = r.clients?.name || clientsMap[r.client_id]?.name || "Rental Customer";
        const vehiclePlate = r.vehicles?.plate || vehiclesMap[r.vehicle_id]?.plate || "Fleet Vehicle";
        unifiedItems.push({
          _type: "rental",
          id: r.id,
          code: r.agreement_number || `RNT-${r.id}`,
          title: r.agreement_number || `Rental Agreement`,
          sub: `${clientName} • ${vehiclePlate}`,
          driverName: r.employees?.full_name || (r.rental_type === "With Driver" ? "With Driver" : "Self-Drive"),
          vehiclePlate: vehiclePlate,
          clientName: clientName,
          cargoOrDuration: `${r.total_days || 1} Days • ₱${Number(r.base_rental_amount || 0).toLocaleString()}`,
          status: r.rental_status || "Reserved",
          statusClass: getRentalStatusClass(r.rental_status),
          date: r.start_datetime || r.created_at,
          raw: r,
        });
      });
    }

    // Sort newest first
    unifiedItems.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    // Filter by search
    if (search) {
      unifiedItems = unifiedItems.filter((item) => {
        return (
          item.code.toLowerCase().includes(search) ||
          item.title.toLowerCase().includes(search) ||
          item.sub.toLowerCase().includes(search) ||
          item.clientName.toLowerCase().includes(search) ||
          item.vehiclePlate.toLowerCase().includes(search) ||
          item.driverName.toLowerCase().includes(search) ||
          item.status.toLowerCase().includes(search) ||
          item.cargoOrDuration.toLowerCase().includes(search)
        );
      });
    }

    if (!unifiedItems.length) {
      tripsContainer.innerHTML = `
        <div style="text-align: center; color: var(--text-muted); padding: 48px 20px;">
          <i data-lucide="inbox" size="36" style="margin-bottom: 12px; opacity: 0.3;"></i>
          <p style="font-weight: 600; margin: 0 0 4px;">No services found</p>
          <small style="font-size: 12px; color: var(--text-light);">Try adjusting your filter or search query</small>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    unifiedItems.forEach((item) => {
      const isSelected =
        selectedService &&
        selectedService.type === item._type &&
        selectedService.id === item.id;

      const btn = document.createElement("div");
      btn.className = "trip-item" + (isSelected ? " active" : "");
      btn.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
          <h3 style="margin: 0; font-size: 14.5px; font-weight: 800; color: var(--text-main);">${item.title}</h3>
          <span class="service-type-tag ${item._type}">
            <i data-lucide="${item._type === "hauling" ? "truck" : "car"}" size="11"></i>
            ${item._type === "hauling" ? "Hauling" : "Rental"}
          </span>
        </div>
        <p style="margin: 2px 0 6px; font-size: 12.5px; color: var(--text-muted); font-weight: 500;">
          ${item.sub}
        </p>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 6px;">
          <span style="font-size: 11.5px; color: var(--text-light); font-weight: 600;">
            ${item.cargoOrDuration}
          </span>
          <span class="status-badge ${item.statusClass}">${item.status}</span>
        </div>
      `;
      btn.onclick = () => selectService(item._type, item.id);
      tripsContainer.appendChild(btn);
    });

    if (window.lucide) window.lucide.createIcons();
  };

  const renderTrips = renderServices; // Alias for backward compatibility

  const selectService = (type, id) => {
    selectedService = { type, id };
    if (type === "hauling") {
      selectedTripId = id;
      selectTrip(id);
    } else {
      selectedTripId = null;
      selectRental(id);
    }
  };

  const selectTrip = (id) => {
    const trip = trips.find((t) => t.id === id);
    selectedTripId = id;
    selectedService = { type: "hauling", id };
    renderServices(searchInput.value);

    if (!trip) {
      tripDetails.innerHTML = '<p style="text-align:center;">Select a service</p>';
      return;
    }

    const driver = driversMap[trip.driver_id];
    const vehicle = vehiclesMap[trip.vehicle_id];
    const client = clientsMap[trip.client_id];

    tripDetails.innerHTML = `
      <div class="trip-details-content">
        <div class="detail-card" style="border-left: 4px solid var(--primary);">
          <h4>Trip Number</h4>
          <p style="font-weight: 800; color: var(--primary);">${trip.trip_number}</p>
          <span class="service-type-tag hauling" style="margin-top: 4px; display: inline-flex;">
            <i data-lucide="truck" size="12"></i> Hauling Dispatch
          </span>
        </div>

        <div class="detail-card">
          <h4>Status</h4>
          <select id="updateStatusSelect">
            <option value="Pending" ${trip.status === "Pending" ? "selected" : ""}>Pending</option>
            <option value="In Transit" ${trip.status === "In Transit" ? "selected" : ""}>In Transit</option>
            <option value="Completed" ${trip.status === "Completed" ? "selected" : ""}>Completed</option>
            <option value="Cancelled" ${trip.status === "Cancelled" ? "selected" : ""}>Cancelled</option>
            <option value="Delayed" ${trip.status === "Delayed" ? "selected" : ""}>Delayed</option>
          </select>
          <button id="saveStatusBtn" class="btn-primary" style="margin-top: 6px;">Update</button>
        </div>

        <div class="detail-card">
          <h4>Driver</h4>
          <p>${driver?.full_name || "N/A"}</p>
          <small>Contact: ${driver?.phone || "N/A"}</small>
        </div>

        <div class="detail-card">
          <h4>Vehicle</h4>
          <p>${vehicle?.plate || "N/A"}</p>
          <small>Type: ${vehicle?.vehicle_type || "N/A"}</small>
        </div>

        <div class="detail-card">
          <h4>Pickup</h4>
          <p>${trip.pickup_location} at ${formatDateTime(trip.pickup_time)}</p>
        </div>

        <div class="detail-card">
          <h4>Delivery</h4>
          <p>${trip.delivery_location} at ${formatDateTime(trip.delivery_time)}</p>
        </div>

        <div class="detail-card">
          <h4>Cargo</h4>
          <p>${trip.cargo}</p>
        </div>

        <div class="detail-card">
          <h4>Customer / Shipper</h4>
          <p>${client?.name || trip.customer_number || "Direct Shipper"}</p>
        </div>

        <div class="detail-card" style="background: rgba(37,99,235,0.06); border-color: rgba(37,99,235,0.25);">
          <h4>Tracking Code</h4>
          <p style="font-family: monospace; font-weight: 700; color: #1e40af;">${trip.tracking_code || trip.trip_number}</p>
          <div style="display: flex; gap: 8px; margin-top: 6px;">
            <button id="copyTrackLinkBtn" style="padding: 4px 8px; font-size: 11px; background: #1e40af; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: 600;">
              Copy Live Link
            </button>
            <a href="/track/${trip.tracking_code || trip.trip_number}" target="_blank" style="padding: 4px 8px; font-size: 11px; background: #0284c7; color: #fff; text-decoration: none; border-radius: 6px; font-weight: 600; display: inline-flex; align-items: center;">
              Open Radar ↗
            </a>
          </div>
        </div>

        <div class="trip-actions" style="grid-column: 1 / -1; display: flex; gap: 12px; margin-top: 16px;">
          <button id="editTripBtn" class="btn-primary">Edit Trip</button>
          <button id="deleteTripBtn" class="btn-secondary" style="background: var(--error-bg); color: var(--error); border-color: var(--error);">Delete Trip</button>
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();

    document.getElementById("copyTrackLinkBtn")?.addEventListener("click", () => {
      const trackingUrl = `${window.location.origin}/track/${trip.tracking_code || trip.trip_number}`;
      navigator.clipboard.writeText(trackingUrl);
      alert(`Customer Tracking Link copied to clipboard:\n${trackingUrl}`);
    });

    document.getElementById("saveStatusBtn").addEventListener("click", async () => {
      const newStatus = document.getElementById("updateStatusSelect").value;
      const result = await window.api.updateTripStatus(id, newStatus);
      if (!result.success) return alert("Failed to update: " + (result.error || ""));
      // After update, main will recalculate statuses for driver/vehicle. Just refresh UI.
      await loadResources();
      await loadServices();
      selectTrip(id);
    });

    document.getElementById("editTripBtn")?.addEventListener("click", () => {
      editingTripId = id;
      modal.style.display = "flex";
      
      // Remove disabled state temporarily to allow selecting current values
      Array.from(inputs.driver.options).forEach(opt => opt.disabled = false);
      Array.from(inputs.vehicle.options).forEach(opt => opt.disabled = false);

      inputs.tripNumber.value = trip.trip_number || "";
      inputs.driver.value = trip.driver_id || "";
      inputs.vehicle.value = trip.vehicle_id || "";
      clientSelect.value = trip.client_id || "";
      inputs.customerNumber.value = trip.customer_number || "";
      inputs.pickupLocation.value = trip.pickup_location || "";
      inputs.deliveryLocation.value = trip.delivery_location || "";
      
      if (trip.pickup_time) inputs.pickupTime.value = new Date(trip.pickup_time).toISOString().slice(0, 16);
      if (trip.delivery_time) inputs.deliveryTime.value = new Date(trip.delivery_time).toISOString().slice(0, 16);
      
      inputs.cargo.value = trip.cargo || "";
      inputs.status.value = trip.status || "Pending";
      
      showDriverInfo();
      showVehicleInfo();
      showClientInfo();
    });

    document.getElementById("deleteTripBtn")?.addEventListener("click", async () => {
      if (confirm(`Are you sure you want to delete trip ${trip.trip_number}? This action cannot be undone.`)) {
        const result = await window.api.deleteTrip(id);
        if (!result.success) return alert("Failed to delete trip: " + (result.error || ""));
        selectedTripId = null;
        selectedService = null;
        await loadResources();
        await loadServices();
        tripDetails.innerHTML = '<div class="no-trip-selected" style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--text-muted);"><i data-lucide="layers" size="48" style="margin-bottom: 16px; opacity: 0.2;"></i><p>Select a service to view dispatch & contract details</p></div>';
        if (window.lucide) window.lucide.createIcons();
      }
    });
  };

  // --------------------
  // Rental Details Viewer
  // --------------------
  const selectRental = (id) => {
    const rental = rentals.find((r) => r.id === id);
    selectedService = { type: "rental", id };
    renderServices(searchInput?.value || "");

    if (!rental) {
      tripDetails.innerHTML = '<p style="text-align:center;">Select a service agreement</p>';
      return;
    }

    const client = rental.clients || clientsMap[rental.client_id];
    const vehicle = rental.vehicles || vehiclesMap[rental.vehicle_id];
    const driver = rental.employees || driversMap[rental.driver_id];

    tripDetails.innerHTML = `
      <div class="trip-details-content">
        <div class="detail-card" style="border-left: 4px solid #673ab7;">
          <h4>Rental Agreement Number</h4>
          <p style="font-weight: 800; color: #673ab7;">${rental.agreement_number || ("RNT-" + rental.id)}</p>
          <span class="service-type-tag rental" style="margin-top: 4px; display: inline-flex;">
            <i data-lucide="car" size="12"></i> Car Rental Agreement
          </span>
        </div>

        <div class="detail-card">
          <h4>Rental Status</h4>
          <div style="display: flex; gap: 8px; margin-top: 4px;">
            <select id="updateRentalStatusSelect" style="flex: 1; padding: 6px 10px; border-radius: var(--radius-sm); border: 1px solid var(--border); font-size: 13px;">
              <option value="Reserved" ${rental.rental_status === "Reserved" ? "selected" : ""}>Reserved</option>
              <option value="Active" ${rental.rental_status === "Active" ? "selected" : ""}>Active (Checked Out)</option>
              <option value="Completed" ${rental.rental_status === "Completed" ? "selected" : ""}>Completed (Returned)</option>
              <option value="Cancelled" ${rental.rental_status === "Cancelled" ? "selected" : ""}>Cancelled</option>
            </select>
            <button id="saveRentalStatusBtn" class="btn-primary" style="padding: 6px 14px; font-size: 13px; background: #673ab7;">Update</button>
          </div>
        </div>

        <div class="detail-card">
          <h4>Customer / Lessee</h4>
          <p style="font-weight: 700;">${client?.name || "Direct Customer"}</p>
          <small style="color: var(--text-muted); display: block;">${client?.company_name ? client.company_name + " • " : ""}${client?.phone || client?.email || "No contact info"}</small>
        </div>

        <div class="detail-card">
          <h4>Assigned Vehicle</h4>
          <p style="font-weight: 700;">${vehicle?.plate || "N/A"}</p>
          <small style="color: var(--text-muted); display: block;">${vehicle?.brand || ""} ${vehicle?.model || ""} (${vehicle?.vehicle_type || "Rental Fleet"})</small>
        </div>

        <div class="detail-card">
          <h4>Rental Period</h4>
          <p>From: <strong>${formatDateTime(rental.start_datetime)}</strong></p>
          <p>To: <strong>${formatDateTime(rental.expected_return_datetime)}</strong></p>
          <small style="color: #673ab7; font-weight: 700;">Duration: ${rental.total_days || 1} day(s)</small>
        </div>

        <div class="detail-card">
          <h4>Rental Type & Driver</h4>
          <p style="font-weight: 700;">${rental.rental_type || "Self-Drive"}</p>
          <small style="color: var(--text-muted);">${rental.rental_type === "With Driver" ? (driver?.full_name ? "Driver: " + driver.full_name : "Driver Assigned") : "Customer Self-Drive"}</small>
        </div>

        <div class="detail-card" style="background: rgba(103, 58, 183, 0.05); border-color: rgba(103, 58, 183, 0.25);">
          <h4>Financial Breakdown</h4>
          <div style="font-size: 13px; line-height: 1.6; margin-top: 4px;">
            <div>Daily Rate: <strong>₱${Number(rental.daily_rate || 0).toLocaleString()}</strong> / day</div>
            <div>Security Deposit: <strong>₱${Number(rental.security_deposit || 0).toLocaleString()}</strong></div>
            <div style="margin-top: 6px; padding-top: 6px; border-top: 1px dashed rgba(103,58,183,0.3); font-weight: 800; font-size: 14px; color: #673ab7;">
              Total Estimated: ₱${Number(rental.base_rental_amount || 0).toLocaleString()}
            </div>
          </div>
        </div>

        <div class="detail-card">
          <h4>Notes / Remarks</h4>
          <p style="font-size: 12.5px; color: var(--text-muted);">${rental.notes || "No special instructions provided."}</p>
        </div>

        <div class="trip-actions" style="grid-column: 1 / -1; display: flex; gap: 12px; margin-top: 16px;">
          ${rental.rental_status === "Reserved" ? '<button id="checkoutRentalBtn" class="btn-primary" style="background: #16a34a; border-color: #16a34a;"><i data-lucide="key" size="14"></i> Handover / Check Out</button>' : ""}
          ${rental.rental_status === "Active" ? '<button id="returnRentalBtn" class="btn-primary" style="background: #2563eb; border-color: #2563eb;"><i data-lucide="check-square" size="14"></i> Complete Return</button>' : ""}
          <button id="deleteRentalBtn" class="btn-secondary" style="background: var(--error-bg); color: var(--error); border-color: var(--error);"><i data-lucide="trash-2" size="14"></i> Delete Agreement</button>
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();

    document.getElementById("saveRentalStatusBtn")?.addEventListener("click", async () => {
      const newStatus = document.getElementById("updateRentalStatusSelect")?.value;
      if (!newStatus) return;
      const res = await window.api.rentals.updateStatus(id, newStatus);
      if (res?.success === false) return alert("Failed to update status: " + res.error);
      alert("Rental status updated to " + newStatus);
      await loadServices();
      selectRental(id);
    });

    document.getElementById("checkoutRentalBtn")?.addEventListener("click", async () => {
      if (confirm("Proceed with vehicle dispatch and handover to customer?")) {
        const res = await window.api.rentals.updateStatus(id, "Active");
        if (res?.success === false) return alert("Failed to check out: " + res.error);
        alert("Vehicle successfully checked out to customer!");
        await loadServices();
        selectRental(id);
      }
    });

    document.getElementById("returnRentalBtn")?.addEventListener("click", async () => {
      if (confirm("Mark vehicle as returned and complete this rental agreement?")) {
        const res = await window.api.rentals.updateStatus(id, "Completed");
        if (res?.success === false) return alert("Failed to complete return: " + res.error);
        alert("Vehicle successfully returned! Security deposit can now be reconciled.");
        await loadServices();
        selectRental(id);
      }
    });

    document.getElementById("deleteRentalBtn")?.addEventListener("click", async () => {
      if (confirm(`Are you sure you want to delete rental agreement ${rental.agreement_number || id}? This cannot be undone.`)) {
        const res = await window.api.rentals.delete(id);
        if (res?.success === false) return alert("Failed to delete agreement: " + res.error);
        selectedService = null;
        await loadServices();
        tripDetails.innerHTML = '<div class="no-trip-selected" style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--text-muted);"><i data-lucide="layers" size="48" style="margin-bottom: 16px; opacity: 0.2;"></i><p>Select a service to view dispatch & contract details</p></div>';
        if (window.lucide) window.lucide.createIcons();
      }
    });
  };

  // --------------------
  // Modal handling
  // --------------------
  const openModal = async () => {
    editingTripId = null;
    modal.style.display = "flex";
    newTripForm.reset();
    driverInfo.innerHTML = vehicleInfo.innerHTML = clientInfo.innerHTML = "";

    // Set calendar min date to now (prevent scheduling in the past)
    const now = new Date();
    const localISO = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    inputs.pickupTime.min = localISO;
    inputs.deliveryTime.min = localISO;

    await Promise.all([loadTripNumber(), loadCustomerNumber(), loadResources()]);
  };

  // When pickup time changes, update delivery min to be after pickup
  inputs.pickupTime.addEventListener("change", () => {
    if (inputs.pickupTime.value) {
      inputs.deliveryTime.min = inputs.pickupTime.value;
      // Clear delivery if it's now before pickup
      if (inputs.deliveryTime.value && inputs.deliveryTime.value <= inputs.pickupTime.value) {
        inputs.deliveryTime.value = "";
      }
    }
  });
  const closeModal = () => (modal.style.display = "none");

  // --------------------
  // Service Selector & Rental Modal Handling
  // --------------------
  const serviceOptionModal = document.getElementById("serviceOptionModal");
  const closeServiceOptionBtn = document.getElementById("closeServiceOptionBtn");
  const cardSelectHauling = document.getElementById("cardSelectHauling");
  const cardSelectRental = document.getElementById("cardSelectRental");
  const newRentalModal = document.getElementById("newRentalModal");
  const closeRentalModalBtn = document.getElementById("closeRentalModalBtn");
  const cancelRentalBtn = document.getElementById("cancelRentalBtn");
  const newRentalForm = document.getElementById("newRentalForm");

  const openServiceOptionModal = () => {
    if (serviceOptionModal) {
      serviceOptionModal.style.display = "flex";
      if (window.lucide) window.lucide.createIcons();
    } else {
      openModal();
    }
  };

  const closeServiceOptionModal = () => {
    if (serviceOptionModal) serviceOptionModal.style.display = "none";
  };

  newTripBtn.addEventListener("click", openServiceOptionModal);
  closeServiceOptionBtn?.addEventListener("click", closeServiceOptionModal);
  serviceOptionModal?.addEventListener("click", (e) => {
    if (e.target === serviceOptionModal) closeServiceOptionModal();
  });

  cardSelectHauling?.addEventListener("click", () => {
    closeServiceOptionModal();
    openModal();
  });

  // Rental Modal Logic
  const openRentalModal = () => {
    closeServiceOptionModal();
    if (!newRentalModal) return;
    newRentalForm?.reset();

    // Populate dropdowns with current resources
    const clientSelect = document.getElementById("rentalClientSelect");
    if (clientSelect) {
      clientSelect.innerHTML = '<option value="">Select Customer...</option>' +
        clients.map(c => `<option value="${c.id}">${c.name || 'Client #' + c.id} (${c.email || c.phone || 'No Contact'})</option>`).join('');
    }

    const vehicleSelect = document.getElementById("rentalVehicleSelect");
    if (vehicleSelect) {
      vehicleSelect.innerHTML = '<option value="">Select Available Vehicle...</option>' +
        vehicles.map(v => `<option value="${v.id}" data-rate="${v.rental_rate_per_day || 2500}" data-deposit="${v.security_deposit_amount || 5000}">${v.brand} ${v.model} (${v.plate}) - ₱${v.rental_rate_per_day || 2500}/day</option>`).join('');
    }

    const now = new Date();
    const localNow = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000 - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

    const startInput = document.getElementById("rentalStartDateTime");
    const returnInput = document.getElementById("rentalReturnDateTime");
    if (startInput) startInput.value = localNow;
    if (returnInput) returnInput.value = tomorrow;

    calculateRentalTotal();
    newRentalModal.style.display = "flex";
    if (window.lucide) window.lucide.createIcons();
  };

  const closeRentalModal = () => {
    if (newRentalModal) newRentalModal.style.display = "none";
  };

  cardSelectRental?.addEventListener("click", openRentalModal);
  closeRentalModalBtn?.addEventListener("click", closeRentalModal);
  cancelRentalBtn?.addEventListener("click", closeRentalModal);
  newRentalModal?.addEventListener("click", (e) => {
    if (e.target === newRentalModal) closeRentalModal();
  });

  const onRentalVehicleChange = () => {
    const select = document.getElementById("rentalVehicleSelect");
    const selectedOption = select?.options[select.selectedIndex];
    if (selectedOption?.dataset?.rate) {
      const rateInput = document.getElementById("rentalDailyRate");
      const depositInput = document.getElementById("rentalSecurityDeposit");
      if (rateInput) rateInput.value = selectedOption.dataset.rate;
      if (depositInput) depositInput.value = selectedOption.dataset.deposit || 5000;
    }
    calculateRentalTotal();
  };

  const calculateRentalTotal = () => {
    const startVal = document.getElementById("rentalStartDateTime")?.value;
    const returnVal = document.getElementById("rentalReturnDateTime")?.value;
    const rateVal = Number(document.getElementById("rentalDailyRate")?.value || 0);

    const daysInput = document.getElementById("rentalEstDays");
    const totalInput = document.getElementById("rentalTotalAmount");

    if (startVal && returnVal && new Date(returnVal) > new Date(startVal)) {
      const diffTime = Math.abs(new Date(returnVal) - new Date(startVal));
      const days = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
      if (daysInput) daysInput.value = days;
      if (totalInput) totalInput.value = (days * rateVal).toFixed(2);
    } else {
      if (daysInput) daysInput.value = 1;
      if (totalInput) totalInput.value = rateVal.toFixed(2);
    }
  };

  document.getElementById("rentalVehicleSelect")?.addEventListener("change", onRentalVehicleChange);
  document.getElementById("rentalStartDateTime")?.addEventListener("change", calculateRentalTotal);
  document.getElementById("rentalReturnDateTime")?.addEventListener("change", calculateRentalTotal);
  document.getElementById("rentalDailyRate")?.addEventListener("input", calculateRentalTotal);

  newRentalForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      client_id: document.getElementById("rentalClientSelect")?.value,
      vehicle_id: document.getElementById("rentalVehicleSelect")?.value,
      start_datetime: document.getElementById("rentalStartDateTime")?.value,
      expected_return_datetime: document.getElementById("rentalReturnDateTime")?.value,
      rental_type: document.getElementById("rentalTypeSelect")?.value,
      daily_rate: document.getElementById("rentalDailyRate")?.value,
      security_deposit: document.getElementById("rentalSecurityDeposit")?.value,
      total_days: document.getElementById("rentalEstDays")?.value,
      base_rental_amount: document.getElementById("rentalTotalAmount")?.value,
      notes: document.getElementById("rentalNotes")?.value,
      rental_status: "Reserved"
    };

    if (window.api && window.api.rentals) {
      const res = await window.api.rentals.create(payload);
      if (res && res.success) {
        alert("Rental agreement created successfully!");
        closeRentalModal();
        await loadResources();
      } else {
        alert("Error creating rental agreement: " + (res?.error || "Unknown error"));
      }
    } else {
      alert("Rentals API is not available.");
    }
  });

  closeModalBtn.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
  // Only close modal on Escape if it's currently visible
  const _schedulingEscapeHandler = (e) => {
    if (e.key === "Escape") {
      if (modal && modal.style.display === "flex") closeModal();
      if (serviceOptionModal && serviceOptionModal.style.display === "flex") closeServiceOptionModal();
      if (newRentalModal && newRentalModal.style.display === "flex") closeRentalModal();
    }
  };
  document.addEventListener("keydown", _schedulingEscapeHandler);

  // --------------------
  // Package Estimation & Dual-Leg Calculator
  // --------------------
  const pkgInputs = {
    length: document.getElementById("pkgLength"),
    width: document.getElementById("pkgWidth"),
    height: document.getElementById("pkgHeight"),
    weight: document.getElementById("pkgWeight"),
    fragile: document.getElementById("pkgFragile"),
    express: document.getElementById("pkgExpress"),
    volWeight: document.getElementById("estVolWeight"),
    chargeableWeight: document.getElementById("estChargeableWeight"),
    vehicleTier: document.getElementById("estVehicleTier"),
    fareAmount: document.getElementById("estFareAmount"),
  };

  let currentPackageEstimate = null;
  let currentDualLegEstimate = null;

  const updatePackageEstimation = async () => {
    const l = parseFloat(pkgInputs.length?.value) || 0;
    const w = parseFloat(pkgInputs.width?.value) || 0;
    const h = parseFloat(pkgInputs.height?.value) || 0;
    const wt = parseFloat(pkgInputs.weight?.value) || 0;

    if (l > 0 && w > 0 && h > 0) {
      if (window.api?.tracking?.estimatePackage) {
        const res = await window.api.tracking.estimatePackage({
          lengthCm: l,
          widthCm: w,
          heightCm: h,
          actualWeightKg: wt,
          distanceKm: currentDualLegEstimate?.totalDistanceKm || 25,
          isFragile: pkgInputs.fragile?.checked,
          isExpress: pkgInputs.express?.checked,
        });

        if (res?.success && res?.data) {
          currentPackageEstimate = res.data;
          if (pkgInputs.volWeight) pkgInputs.volWeight.textContent = `${res.data.volumetricWeightKg} kg`;
          if (pkgInputs.chargeableWeight) pkgInputs.chargeableWeight.textContent = `${res.data.chargeableWeightKg} kg`;
          if (pkgInputs.vehicleTier) pkgInputs.vehicleTier.textContent = res.data.recommendedVehicle;
          if (pkgInputs.fareAmount) pkgInputs.fareAmount.textContent = `₱${res.data.totalEstimatedCost.toLocaleString()}`;
        }
      }
    }
  };

  [pkgInputs.length, pkgInputs.width, pkgInputs.height, pkgInputs.weight, pkgInputs.fragile, pkgInputs.express].forEach(el => {
    el?.addEventListener("input", updatePackageEstimation);
    el?.addEventListener("change", updatePackageEstimation);
  });

  // Calculate Dual-Leg Route
  const calcRouteBtn = document.getElementById("calcRouteBtn");
  calcRouteBtn?.addEventListener("click", async () => {
    const pickup = inputs.pickupLocation.value.trim();
    const delivery = inputs.deliveryLocation.value.trim();
    if (!pickup || !delivery) {
      return alert("Please enter both pickup and delivery locations first.");
    }

    calcRouteBtn.textContent = "Calculating...";
    try {
      if (window.api?.tracking?.getDualLegEstimate) {
        // Mock approximate lat/long coordinates based on location strings
        const res = await window.api.tracking.getDualLegEstimate({
          hq: { lat: 14.546827, lng: 121.229383, address: "Malalim St, Sitio Malalim, Morong, 1960 Rizal" },
          pickup: { lat: 14.5547, lng: 121.0244, address: pickup },
          delivery: { lat: 14.6760, lng: 121.0437, address: delivery }
        });

        if (res.success && res.data) {
          currentDualLegEstimate = res.data;
          const leg1 = res.data.dispatchLeg;
          const leg2 = res.data.transitLeg;
          
          document.getElementById("leg1Stats").textContent = `${leg1.distanceKm} km • ~${leg1.durationMins} mins`;
          document.getElementById("leg2Stats").textContent = `${leg2.distanceKm} km • ~${leg2.durationMins} mins`;
          updatePackageEstimation();
        }
      }
    } catch (err) {
      console.warn("Route estimation failed:", err);
    } finally {
      calcRouteBtn.textContent = "Calculate Route";
    }
  });

  // Dropdown listeners
  inputs.driver.addEventListener("change", showDriverInfo);
  inputs.vehicle.addEventListener("change", showVehicleInfo);
  clientSelect.addEventListener("change", showClientInfo);

  // Add Trip
  newTripForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const driverOpt = inputs.driver.options[inputs.driver.selectedIndex];
    const vehicleOpt = inputs.vehicle.options[inputs.vehicle.selectedIndex];

    if (driverOpt?.disabled) return alert("Selected driver unavailable");
    if (vehicleOpt?.disabled) return alert("Vehicle in use");

    // Date validation
    if (inputs.pickupTime.value && inputs.deliveryTime.value) {
      const pickup = new Date(inputs.pickupTime.value);
      const delivery = new Date(inputs.deliveryTime.value);
      if (delivery <= pickup) {
        return alert("Delivery time must be after pickup time.");
      }
    }

    if (!inputs.pickupLocation.value.trim() || !inputs.deliveryLocation.value.trim()) {
      return alert("Pickup and delivery locations are required.");
    }

    const tripPayload = {
      trip_number: inputs.tripNumber.value,
      driver_id: inputs.driver.value || null,
      vehicle_id: inputs.vehicle.value || null,
      client_id: clientSelect.value || null,
      customer_number: inputs.customerNumber.value,
      pickup_location: inputs.pickupLocation.value,
      delivery_location: inputs.deliveryLocation.value,
      pickup_time: inputs.pickupTime.value,
      delivery_time: inputs.deliveryTime.value,
      cargo: inputs.cargo.value,
      status: inputs.status.value || "Pending",
      package_length_cm: parseFloat(pkgInputs.length?.value) || null,
      package_width_cm: parseFloat(pkgInputs.width?.value) || null,
      package_height_cm: parseFloat(pkgInputs.height?.value) || null,
      package_weight_kg: parseFloat(pkgInputs.weight?.value) || null,
      volumetric_weight_kg: currentPackageEstimate?.volumetricWeightKg || null,
      chargeable_weight_kg: currentPackageEstimate?.chargeableWeightKg || null,
      estimated_fare: currentPackageEstimate?.totalEstimatedCost || null,
      leg1_distance_km: currentDualLegEstimate?.dispatchLeg?.distanceKm || null,
      leg1_duration_mins: currentDualLegEstimate?.dispatchLeg?.durationMins || null,
      leg2_distance_km: currentDualLegEstimate?.transitLeg?.distanceKm || null,
      leg2_duration_mins: currentDualLegEstimate?.transitLeg?.durationMins || null,
      total_est_duration_mins: currentDualLegEstimate?.totalDurationMins || null,
    };

    if (editingTripId) {
      const result = await window.api.updateTrip(editingTripId, tripPayload);
      if (!result.success) {
        alert("Failed to update: " + result.error);
        return;
      }
      alert("Trip updated!");
    } else {
      const result = await window.api.addTrip(tripPayload);
      if (!result.success) {
        alert("Failed to create: " + result.error);
        // Force-reload resources in case of partial changes
        await loadResources();
        await loadTrips();
        return;
      }
      alert("Trip created with automated estimation!");
    }

    // UI feedback
    closeModal();

    // load fresh data (main recalc runs server-side)
    await loadResources();
    await loadTrips();
  });

  // Search
  searchInput.addEventListener("input", (e) => renderTrips(e.target.value));

  // Realtime: react to DB changes pushed from main
  if (window.api && window.api.onRealtime) {
    window._schedulingRealtimeUnsub = window.api.onRealtime((evt, data) => {
      try {
        if (!data || !data.table) return;
        if (["trips", "vehicles", "employees", "clients"].includes(data.table)) {
          loadResources();
          loadTrips();
        }
      } catch (e) {
        console.error("realtime handler err:", e);
      }
    });
  }

  // Date text
  currentDate.textContent = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  // Initial load
  (async () => {
    const loader = document.getElementById("loading-overlay");
    loader?.classList.add("visible");
    const start = Date.now();
    try {
      await loadResources();
      await loadTrips();
      if (window.lucide) window.lucide.createIcons();

      // Check URL parameters for direct modal triggering
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get("open") === "hauling") {
        setTimeout(() => openModal(), 200);
      } else if (urlParams.get("open") === "rental") {
        setTimeout(() => openRentalModal(), 200);
      } else if (urlParams.get("open") === "services") {
        setTimeout(() => openServiceOptionModal(), 200);
      }
    } finally {
      const delta = Date.now() - start;
      setTimeout(() => loader?.classList.remove("visible"), Math.max(0, 500 - delta));
    }
  })();
};

// Auto-run
if (document.readyState !== "loading") window.initScheduling_page();
else document.addEventListener("DOMContentLoaded", window.initScheduling_page);
