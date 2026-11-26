// Remembers the customer's own details and bookings ON THIS DEVICE ONLY
// (localStorage). Nothing here is sent anywhere until the customer books.
// Used by reserve.html (fill the form, remember the booking) and
// manage.html (fill name/phone, one-tap "your bookings").
(function () {
  var KEY = 'kamitakada-customer-v1';

  function tokyoToday() {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function read() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || 'null');
      return v && typeof v === 'object' ? v : null;
    } catch (e) { return null; }
  }
  function write(v) {
    try { localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch (e) { return false; }
  }
  function clean(list) {
    var today = tokyoToday();
    return (Array.isArray(list) ? list : [])
      .filter(function (b) { return b && /^\d{4}-\d{2}-\d{2}$/.test(b.date) && /^\d{2}:\d{2}$/.test(b.time) && b.date >= today; })
      .sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); })
      .slice(0, 10);
  }

  window.CustomerStore = {
    // {name, phone, email} or null
    contact: function () {
      var v = read();
      return v && (v.name || v.phone) ? { name: v.name || '', phone: v.phone || '', email: v.email || '' } : null;
    },
    // Saving is on unless the customer turned it off on this device.
    enabled: function () { var v = read(); return !(v && v.off); },
    saveContact: function (c) {
      var v = read() || {};
      v.off = false; v.name = String(c.name || '').trim(); v.phone = String(c.phone || '').trim(); v.email = String(c.email || '').trim();
      v.bookings = clean(v.bookings);
      write(v);
    },
    // "Don't keep my details on this device": forget everything, remember the choice.
    turnOff: function () { write({ off: true }); },
    clear: function () { try { localStorage.removeItem(KEY); } catch (e) {} },
    bookings: function () {
      var v = read();
      if (!v) return [];
      var list = clean(v.bookings);
      if (list.length !== (v.bookings || []).length) { v.bookings = list; write(v); }
      return list;
    },
    addBooking: function (b) {
      var v = read();
      if (!v || v.off) return;
      var list = clean(v.bookings).filter(function (x) { return !(x.date === b.date && x.time === b.time); });
      list.push({ date: b.date, time: b.time, menu: b.menu || null });
      v.bookings = clean(list);
      write(v);
    },
    removeBooking: function (date, time) {
      var v = read();
      if (!v || !v.bookings) return;
      v.bookings = clean(v.bookings).filter(function (x) { return !(x.date === date && x.time === time); });
      write(v);
    },
    moveBooking: function (from, to) {
      var v = read();
      if (!v || v.off) return;
      var old = (v.bookings || []).find(function (x) { return x.date === from.date && x.time === from.time; });
      v.bookings = (v.bookings || []).filter(function (x) { return x !== old; });
      v.bookings.push({ date: to.date, time: to.time, menu: (old && old.menu) || null });
      v.bookings = clean(v.bookings);
      write(v);
    }
  };
})();
