const Appointment = require('../models/Appointment');
const { HttpError } = require('../errors');
const { DATE_RE, toInstant, minutesOf, formatMinutes, addDays, todayInClinic } = require('./time');

async function dayAvailability(doctor, date) {
  const opening = minutesOf(doctor.workStart);
  const closing = minutesOf(doctor.workEnd);
  const dayStart = toInstant(date, '00:00');
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  const booked = await Appointment.find({
    doctor: doctor._id,
    status: 'booked',
    startsAt: { $gte: dayStart, $lt: dayEnd },
  }).populate('patient', 'name');

  const now = new Date();
  const slots = [];
  for (let m = opening; m + doctor.slotMinutes <= closing; m += doctor.slotMinutes) {
    const time = formatMinutes(m);
    const startsAt = toInstant(date, time);
    const taken = booked.find((a) => a.startsAt.getTime() === startsAt.getTime());
    slots.push({
      time,
      startsAt: startsAt.toISOString(),
      available: !taken && startsAt > now,
      bookedBy: taken ? taken.patient.name : undefined,
      reason: taken ? taken.reason : undefined,
    });
  }
  return { date, slots };
}

async function availability(doctor, query) {
  const date = query.date || todayInClinic();
  if (!DATE_RE.test(date)) throw new HttpError(400, 'VALIDATION', 'date must look like 2026-12-01.');
  const days = Number(query.days) || 1;

  const result = [];
  for (let i = 0; i < days; i += 1) {
    result.push(await dayAvailability(doctor, addDays(date, i)));
  }
  return result;
}

module.exports = { availability };
