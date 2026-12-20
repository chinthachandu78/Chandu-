const backdrop = document.querySelector("#bookingBackdrop");
const seatStep = document.querySelector("#seatStep");
const reviewStep = document.querySelector("#reviewStep");
const confirmationStep = document.querySelector("#confirmationStep");
const seatMap = document.querySelector("#seatMap");
const seatCount = document.querySelector("#seatCount");
const totalPrice = document.querySelector("#totalPrice");
const continueButton = document.querySelector("#continueBooking");
const selectedSeats = new Set();
const unavailableSeats = new Set(["A3", "A4", "B7", "C2", "D5", "D6", "F8"]);
let selectedTime = "10:30 AM";
const seatPrice = 220;

function createSeats() {
  seatMap.replaceChildren();
  const rows = ["A", "B", "C", "D", "E", "F"];

  rows.forEach((row) => {
    for (let number = 1; number <= 8; number += 1) {
      const seatId = `${row}${number}`;
      const seat = document.createElement("button");
      seat.type = "button";
      seat.className = "seat";
      seat.textContent = seatId;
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
  const sortedSeats = [...selectedSeats].sort();
  const count = sortedSeats.length;
  seatCount.textContent = count ? `${count} seat${count === 1 ? "" : "s"} selected` : "No seats selected";
  totalPrice.textContent = `₹${count * seatPrice}`;
  continueButton.disabled = count === 0;
}

function openBooking() {
  selectedSeats.clear();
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

document.querySelectorAll(".primary-button, .book-button, .card-ticket").forEach((button) => {
  button.addEventListener("click", openBooking);
});

document.querySelector("#closeBooking").addEventListener("click", closeBooking);
backdrop.addEventListener("click", (event) => {
  if (event.target === backdrop) closeBooking();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !backdrop.hidden) closeBooking();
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
  document.querySelector("#reviewTime").textContent = selectedTime;
  document.querySelector("#reviewSeats").textContent = seats.join(", ");
  document.querySelector("#reviewTotal").textContent = `₹${seats.length * seatPrice}`;
  seatStep.hidden = true;
  reviewStep.hidden = false;
});

document.querySelector("#backToSeats").addEventListener("click", () => {
  reviewStep.hidden = true;
  seatStep.hidden = false;
});

document.querySelector("#confirmBooking").addEventListener("click", () => {
  const seats = [...selectedSeats].sort();
  const code = `MM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  document.querySelector("#confirmationDetails").textContent =
    `Avengers: Doomsday · ${selectedTime} · Seats ${seats.join(", ")}`;
  document.querySelector("#confirmationCode").textContent = `Ticket code: ${code}`;
  reviewStep.hidden = true;
  confirmationStep.hidden = false;
});

document.querySelector("#finishBooking").addEventListener("click", closeBooking);
