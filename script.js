const backdrop = document.querySelector("#bookingBackdrop");
const seatStep = document.querySelector("#seatStep");
const reviewStep = document.querySelector("#reviewStep");
const confirmationStep = document.querySelector("#confirmationStep");
const seatMap = document.querySelector("#seatMap");
const seatCount = document.querySelector("#seatCount");
const totalPrice = document.querySelector("#totalPrice");
const continueButton = document.querySelector("#continueBooking");
const accountBackdrop = document.querySelector("#accountBackdrop");
const accountForm = document.querySelector("#accountForm");
const accountNameField = document.querySelector("#nameField");
const accountPassword = accountForm.elements.password;
const selectedSeats = new Set();
const unavailableSeats = new Set(["A3", "A4", "B7", "C2", "D5", "D6", "F8"]);
const seatPrice = 220;
let selectedTime = "10:30 AM";
let selectedMovie = null;
let selectedCinema = null;
let accountMode = "register";

const cinemas = [
  {
    name: "SV CinePlex (DR Mahal)",
    area: "Ashok Nagar",
    format: "3D / 4K Dolby Atmos",
    hours: "Open today until 10:00 PM",
    movies: ["Avengers: Doomsday", "Kalki 2898 AD", "Pushpa 2: The Rule"],
  },
  {
    name: "NVR SANDHYA 4K DOLBY ATMOS",
    area: "Tata Nagar",
    format: "Dolby Atmos",
    hours: "6:00 AM–12:00 AM",
    movies: ["Dune: Part Two", "Pushpa 2: The Rule", "Inside Out 2"],
  },
  {
    name: "PGR Cinemas, 4K Dolby Atmos",
    area: "Tata Nagar",
    format: "4K Dolby Atmos",
    hours: "Hours unconfirmed",
    movies: ["Inside Out 2", "Kalki 2898 AD", "Avengers: Doomsday"],
  },
  {
    name: "CS Cinemas 4K DOLBY Atmos",
    area: "RS Gardens",
    format: "4K Dolby Atmos",
    hours: "Listed 24 hours",
    movies: ["Pushpa 2: The Rule", "Avengers: Doomsday", "Dune: Part Two"],
  },
  {
    name: "NVR Jayasyam Theatre 4K/Dolby",
    area: "Tata Nagar",
    format: "4K / Dolby",
    hours: "Hours unconfirmed",
    movies: ["Dune: Part Two", "Inside Out 2", "Kalki 2898 AD"],
  },
  {
    name: "Krishna Teja Group Theatres",
    area: "T.P. Area",
    format: "Standard",
    hours: "Hours unconfirmed",
    movies: ["Kalki 2898 AD", "Pushpa 2: The Rule", "Inside Out 2"],
  },
];

const movieDetails = {
  "Avengers: Doomsday": "3D · 4K Dolby Atmos · Telugu & English",
  "Kalki 2898 AD": "Sci-fi · Telugu & Hindi",
  "Pushpa 2: The Rule": "Action · Telugu & Hindi",
  "Dune: Part Two": "Sci-fi · English",
  "Inside Out 2": "Animation · Telugu & English",
};

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function renderListings() {
  const cinemaGrid = document.querySelector(".cinema-grid");
  const movieGrid = document.querySelector(".movie-grid");
  const listingNote = document.querySelector(".cinema-finder-copy p");
  document.querySelector(".main-nav a").setAttribute("href", "#cinemas");
  cinemaGrid.replaceChildren();
  movieGrid.replaceChildren();
  document.querySelector(".hero-content p").textContent =
    "Browse sample movie assignments across Tirupati halls. Listings and showtimes are illustrative, not live schedules.";
  listingNote.textContent =
    "Sample movie assignments and showtimes for display only; confirm schedules with each cinema.";

  cinemas.forEach((cinema) => {
    const card = makeElement("article", "cinema-card");
    const details = makeElement("div");
    details.append(
      makeElement("h3", "", cinema.name),
      makeElement("p", "", `${cinema.area} · ${cinema.format}`),
      makeElement("p", "cinema-hours", cinema.hours),
      makeElement("p", "cinema-movie", `Sample movies: ${cinema.movies.join(" · ")}`),
    );
    const badge = makeElement("span", "select-cinema-button", `${cinema.movies.length} sample titles`);
    card.append(details, badge);
    cinemaGrid.append(card);

    cinema.movies.forEach((title) => {
      const article = makeElement("article", "movie-card");
      const poster = makeElement("div", "poster-wrap");
      const image = document.createElement("img");
      image.src = "movie-placeholder.svg";
      image.alt = `${title} sample poster`;
      poster.append(
        image,
        makeElement("div", "poster-score", "Sample listing"),
        makeElement("div", "poster-title", title),
      );
      const heading = makeElement("h3", "", title);
      const metadata = makeElement("div", "card-meta");
      metadata.append(
        makeElement("span", "", movieDetails[title]),
        makeElement("span", "", cinema.name),
      );
      const bookButton = makeElement("button", "book-button", "Choose seats");
      bookButton.type = "button";
      bookButton.addEventListener("click", () => openBooking(title, cinema));
      poster.addEventListener("click", () => openBooking(title, cinema));
      poster.setAttribute("role", "button");
      poster.setAttribute("tabindex", "0");
      poster.setAttribute("aria-label", `Book ${title} at ${cinema.name}`);
      poster.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openBooking(title, cinema);
        }
      });
      article.append(poster, heading, metadata, bookButton);
      movieGrid.append(article);
    });
  });
}

function createSeats() {
  seatMap.replaceChildren();
  ["A", "B", "C", "D", "E", "F"].forEach((row) => {
    for (let number = 1; number <= 8; number += 1) {
      const seatId = `${row}${number}`;
      const seat = makeElement("button", "seat", seatId);
      seat.type = "button";
      seat.setAttribute("aria-label", `Seat ${seatId}`);
      if (unavailableSeats.has(seatId)) {
        seat.disabled = true;
        seat.classList.add("unavailable");
      } else {
        seat.addEventListener("click", () => toggleSeat(seat, seatId));
      }
      seatMap.append(seat);
    }
  });
}

function toggleSeat(seat, seatId) {
  if (selectedSeats.has(seatId)) {
    selectedSeats.delete(seatId);
    seat.classList.remove("selected");
  } else if (selectedSeats.size < 8) {
    selectedSeats.add(seatId);
    seat.classList.add("selected");
  }
  updateSummary();
}

function updateSummary() {
  const count = selectedSeats.size;
  seatCount.textContent = count ? `${count} seat${count === 1 ? "" : "s"} selected` : "No seats selected";
  totalPrice.textContent = `₹${count * seatPrice}`;
  continueButton.disabled = count === 0;
}

function openBooking(title, cinema) {
  selectedMovie = title;
  selectedCinema = cinema;
  selectedSeats.clear();
  selectedTime = "10:30 AM";
  document.querySelector("#bookingTitle").textContent = title;
  document.querySelector("#bookingCinema").textContent = `${cinema.name} · ${cinema.format}`;
  document.querySelector("#bookingCinemaChoice").childNodes[0].textContent = cinema.name;
  document.querySelector("#bookingCinemaChoice small").textContent = cinema.area;
  document.querySelectorAll(".showtime-button").forEach((button, index) => {
    button.textContent = ["10:30 AM", "2:15 PM", "6:45 PM", "9:30 PM"][index];
    button.classList.toggle("active", index === 0);
  });
  createSeats();
  updateSummary();
  seatStep.hidden = false;
  reviewStep.hidden = true;
  confirmationStep.hidden = true;
  backdrop.hidden = false;
  document.body.style.overflow = "hidden";
  document.querySelector("#closeBooking").focus();
}

function closeBooking() {
  backdrop.hidden = true;
  document.body.style.overflow = "";
}

document.querySelector("#closeBooking").addEventListener("click", closeBooking);
document.querySelector(".primary-button").addEventListener("click", () => {
  openBooking("Avengers: Doomsday", cinemas[0]);
});
backdrop.addEventListener("click", (event) => {
  if (event.target === backdrop) closeBooking();
});
document.querySelector("#finishBooking").addEventListener("click", closeBooking);
document.querySelector("#backToSeats").addEventListener("click", () => {
  reviewStep.hidden = true;
  seatStep.hidden = false;
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!backdrop.hidden) closeBooking();
    if (!accountBackdrop.hidden) closeAccount();
  }
});

document.querySelectorAll(".showtime-button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".showtime-button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    selectedTime = button.textContent.trim();
  });
});

document.querySelectorAll(".date-button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".date-button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  });
});

document.querySelectorAll(".filter-tabs button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".filter-tabs button").forEach((item) => {
      item.classList.remove("active");
      item.setAttribute("aria-selected", "false");
    });
    button.classList.add("active");
    button.setAttribute("aria-selected", "true");
  });
});

continueButton.addEventListener("click", () => {
  const seats = [...selectedSeats].sort();
  document.querySelector("#reviewMovie").textContent = selectedMovie;
  document.querySelector("#reviewCinema").textContent = selectedCinema.name;
  document.querySelector("#reviewTime").textContent = selectedTime;
  document.querySelector("#reviewSeats").textContent = seats.join(", ");
  document.querySelector("#reviewTotal").textContent = `₹${seats.length * seatPrice}`;
  seatStep.hidden = true;
  reviewStep.hidden = false;
});

document.querySelector("#confirmBooking").addEventListener("click", () => {
  const seats = [...selectedSeats].sort();
  const code = `MM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  document.querySelector("#confirmationDetails").textContent =
    `${selectedMovie} · ${selectedCinema.name} · ${selectedTime} · Seats ${seats.join(", ")}`;
  document.querySelector("#confirmationCode").textContent = `Demo ticket code: ${code}`;
  reviewStep.hidden = true;
  confirmationStep.hidden = false;
});

function setAccountMode(mode) {
  accountMode = mode;
  const registering = mode === "register";
  document.querySelector("#accountTitle").textContent =
    registering ? "Create your account" : "Sign in";
  document.querySelector("#accountSubtitle").textContent = registering
    ? "Sign up to keep your movie nights in one place."
    : "Welcome back. Sign in to your account.";
  document.querySelector("#accountSubmit").textContent = registering ? "Create account" : "Sign in";
  document.querySelector("#accountSwitchText").textContent = registering
    ? "Already have an account?"
    : "New to Movie Magic?";
  document.querySelector("#accountSwitch").textContent = registering ? "Sign in" : "Create account";
  accountNameField.hidden = !registering;
  accountNameField.querySelector("input").required = registering;
  accountPassword.autocomplete = registering ? "new-password" : "current-password";
  accountForm.reset();
  document.querySelector("#accountError").hidden = true;
}

function closeAccount() {
  accountBackdrop.hidden = true;
  document.body.style.overflow = "";
}

async function requestApi(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
  return result;
}

function showSignedIn(user) {
  const profileButton = document.querySelector(".profile-button");
  profileButton.setAttribute("aria-label", `Account: ${user.name}`);
  profileButton.title = user.name;
  accountForm.hidden = true;
  document.querySelector(".account-switch").hidden = true;
  document.querySelector("#signedInPanel").hidden = false;
  document.querySelector("#signedInGreeting").textContent = `Signed in as ${user.name} (${user.email})`;
  document.querySelector("#signedInError").hidden = true;
}

function showSignedOut() {
  const profileButton = document.querySelector(".profile-button");
  profileButton.setAttribute("aria-label", "Profile");
  profileButton.removeAttribute("title");
  accountForm.hidden = false;
  document.querySelector(".account-switch").hidden = false;
  document.querySelector("#signedInPanel").hidden = true;
  setAccountMode("register");
}

async function openAccount() {
  accountBackdrop.hidden = false;
  document.body.style.overflow = "hidden";
  document.querySelector("#closeAccount").focus();
  try {
    const result = await requestApi("/api/me");
    if (result.user) showSignedIn(result.user);
    else showSignedOut();
  } catch (error) {
    showSignedOut();
    const errorElement = document.querySelector("#accountError");
    errorElement.textContent = error.message;
    errorElement.hidden = false;
  }
}

document.querySelector(".profile-button").addEventListener("click", openAccount);
document.querySelector("#closeAccount").addEventListener("click", closeAccount);
accountBackdrop.addEventListener("click", (event) => {
  if (event.target === accountBackdrop) closeAccount();
});
document.querySelector("#accountSwitch").addEventListener("click", () => {
  setAccountMode(accountMode === "register" ? "login" : "register");
});

accountForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const values = new FormData(accountForm);
  const payload = {
    email: values.get("email"),
    password: values.get("password"),
  };
  if (accountMode === "register") payload.name = values.get("name");
  const errorElement = document.querySelector("#accountError");
  errorElement.hidden = true;
  document.querySelector("#accountSubmit").disabled = true;
  try {
    const result = await requestApi(`/api/${accountMode}`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    showSignedIn(result.user);
  } catch (error) {
    errorElement.textContent = error.message;
    errorElement.hidden = false;
  } finally {
    document.querySelector("#accountSubmit").disabled = false;
  }
});

document.querySelector("#signOut").addEventListener("click", async () => {
  try {
    await requestApi("/api/logout", { method: "POST", body: "{}" });
    showSignedOut();
    closeAccount();
  } catch (error) {
    const errorElement = document.querySelector("#signedInError");
    errorElement.textContent = error.message;
    errorElement.hidden = false;
  }
});

renderListings();
