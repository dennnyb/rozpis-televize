// app.js - TV Dashboard Application using Google Calendar API
(function () {
  "use strict";

  // Elements
  let timeEl, dateEl, eventsListEl;
  
  // Auto-scroll variables
  let scrollInterval;
  let scrollTimeout;

  document.addEventListener("DOMContentLoaded", init);

  function init() {
    timeEl = document.getElementById("time");
    dateEl = document.getElementById("date");
    eventsListEl = document.getElementById("events-list");

    renderClock();
    fetchAndRenderEvents();

    // Set up intervals
    setInterval(renderClock, CONFIG.clockInterval);
    setInterval(fetchAndRenderEvents, CONFIG.refreshInterval);
  }

  /**
   * Render current date and time
   */
  function renderClock() {
    const now = new Date();

    // Format date: e.g., "Monday, March 30, 2025"
    const dateOptions = { weekday: "long", year: "numeric", month: "long", day: "numeric" };
    dateEl.textContent = now.toLocaleDateString("cs-CZ", dateOptions);

    // Format time: e.g., "14:30:45"
    const timeStr = now.toLocaleTimeString("cs-CZ", { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    timeEl.textContent = timeStr;
  }

  /**
   * Fetch events natively from Google Calendar API
   */
  async function fetchAndRenderEvents() {
    try {
      if (!CONFIG.calendarId || !CONFIG.apiKey) {
        throw new Error("Missing Calendar ID or API Key in config.");
      }

      // Calculate start and end of current day in local timezone for the API query
      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

      const timeMin = startOfDay.toISOString();
      const timeMax = endOfDay.toISOString();

      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CONFIG.calendarId)}/events?key=${CONFIG.apiKey}&timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&orderBy=startTime`;

      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`API returned status: ${response.status}`);
      }

      const data = await response.json();

      // Parse API response format into simplified objects
      const events = (data.items || []).map(item => {
        let dtStart, dtEnd, isAllDay;

        if (item.start.dateTime) {
          dtStart = new Date(item.start.dateTime);
          dtEnd = new Date(item.end.dateTime);
          isAllDay = false;
        } else {
          dtStart = new Date(item.start.date);
          dtEnd = new Date(item.end.date);
          isAllDay = true;
        }

        return {
          id: item.id,
          summary: item.summary || 'Blok / Volno',
          location: item.location || '',
          dtStart,
          dtEnd,
          isAllDay
        };
      });

      renderEvents(events);

    } catch (error) {
      console.error("Error fetching calendar events:", error.message);
      showError("Nelze načíst rozvrh... Opakuji");
    }
  }

  /**
   * Render parsed events to DOM
   */
  function renderEvents(events) {
    if (events.length === 0) {
      eventsListEl.innerHTML = `
        <div class="no-events">
          Užijte si volný čas!
          <span class="refresh-text">Na dnešek už nejsou naplánovány žádné další události.</span>
        </div>
      `;
      return;
    }

    eventsListEl.innerHTML = "";

    // Sort logically just in case
    events.sort((a, b) => a.dtStart - b.dtStart);

    events.forEach(event => {
      const el = createEventElement(event);
      eventsListEl.appendChild(el);
    });

    highlightActiveEvent();
    startAutoScroll();
  }

  /**
   * Create HTML block for a single event
   */
  function createEventElement(event) {
    const el = document.createElement("div");
    el.className = "event-item";

    if (event.isAllDay) {
      el.innerHTML = `
        <div class="event-details">
          <div class="event-title">${escapeHtml(event.summary)}</div>
          ${event.location ? `<div class="event-subtitle">${escapeHtml(event.location)}</div>` : ''}
        </div>
        <div class="event-time-block">
          <div class="event-time">CELÝ DEN</div>
        </div>
      `;
    } else {
      const timeOpts = { hour: '2-digit', minute: '2-digit', hour12: false };
      const startStr = event.dtStart.toLocaleTimeString('cs-CZ', timeOpts);
      const endStr = event.dtEnd.toLocaleTimeString('cs-CZ', timeOpts);

      el.innerHTML = `
        <div class="event-details">
          <div class="event-title">${escapeHtml(event.summary)}</div>
          ${event.location ? `<div class="event-subtitle">${escapeHtml(event.location)}</div>` : ''}
        </div>
        <div class="event-time-block">
          <div class="event-time">${startStr} - ${endStr}</div>
        </div>
      `;
    }

    // Attach dataset for easy active state calculation
    el.dataset.start = event.dtStart.getTime();
    el.dataset.end = event.dtEnd.getTime();
    el.dataset.allday = event.isAllDay ? "true" : "false";

    return el;
  }

  /**
   * Dynamically highlight the current active event
   */
  function highlightActiveEvent() {
    const now = new Date().getTime();
    const eventItems = document.querySelectorAll(".event-item");

    let foundActive = false;

    eventItems.forEach(item => {
      item.classList.remove("active");
      item.style.animationDelay = (Math.random() * 0.2) + "s"; // stagger entry animations

      const start = parseInt(item.dataset.start);
      const end = parseInt(item.dataset.end);
      const isAllDay = item.dataset.allday === "true";

      if (!isAllDay && now >= start && now <= end) {
        item.classList.add("active");
        foundActive = true;
      }
    });

    if (!foundActive) {
      for (const item of eventItems) {
        const start = parseInt(item.dataset.start);
        if (start > now) {
          item.classList.add("active");
          break;
        }
      }
    }
  }

  /**
   * Auto-scroll logic for digital signage (TV)
   */
  function startAutoScroll() {
    clearInterval(scrollInterval);
    clearTimeout(scrollTimeout);

    const container = eventsListEl;
    
    // Wait a brief moment for layout paints before measuring
    setTimeout(() => {
      // If content fits within container, no scrolling needed
      if (container.scrollHeight <= container.clientHeight) return;

      // 1. Initial position: scroll to the (active - 1) event if it exists, otherwise active, or top
      let targetEl = container.querySelector('.active');
      if (targetEl && targetEl.previousElementSibling) {
        targetEl = targetEl.previousElementSibling;
      }

      if (targetEl) {
        // smoothly scroll such that the target event is at top (with slight padding)
        container.scrollTo({
          top: targetEl.offsetTop - container.offsetTop - 20,
          behavior: 'smooth'
        });
      } else {
        container.scrollTo({ top: 0, behavior: 'smooth' });
      }

      // 2. Wait 5 seconds so users can read the active event
      scrollTimeout = setTimeout(() => {
        // 3. Begin slow continuous scroll down
        scrollInterval = setInterval(() => {
          container.scrollTop += 1; // Move down 1px

          // 4. Check if we hit the bottom
          // Added a small threshold (+5) for precision issues across browsers
          if (Math.ceil(container.scrollTop + container.clientHeight) + 5 >= container.scrollHeight) {
            clearInterval(scrollInterval);
            
            // 5. Wait 3 seconds at the bottom, then loop back to active
            scrollTimeout = setTimeout(() => {
              startAutoScroll();
            }, 3000);
          }
        }, 40); // 40ms interval = smooth 25px per second 
      }, 5000);
    }, 100);
  }

  function showError(msg) {
    if (eventsListEl.innerHTML.includes("spinner") || eventsListEl.innerHTML === "") {
      eventsListEl.innerHTML = `
            <div class="no-events" style="border-color: rgba(239, 68, 68, 0.3);">
            ⚠️ Problém s připojením
            <span class="refresh-text">${escapeHtml(msg)}</span>
            </div>
        `;
    }
  }

  function escapeHtml(text) {
    if (!text) return "";
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

})();
