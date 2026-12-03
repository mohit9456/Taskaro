const cron = require("node-cron");
const Alarm = require("../models/Alarm");
const User = require("../models/User");
const sendPush = require("../services/push.service");

function getTimeInZone(date, timeZone = "Asia/Kolkata") {
  try {
    const timeFormatter = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const dayFormatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
    });

    const parts = timeFormatter.formatToParts(date);
    const hh = parts.find((p) => p.type === "hour")?.value || "00";
    const mm = parts.find((p) => p.type === "minute")?.value || "00";
    const normalizedHour = hh === "24" ? "00" : hh;

    return {
      currentTime: `${normalizedHour}:${mm}`,
      dayName: dayFormatter.format(date), // "Sun", "Mon", ...
    };
  } catch {
    const hh = date.getHours().toString().padStart(2, "0");
    const mm = date.getMinutes().toString().padStart(2, "0");
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return {
      currentTime: `${hh}:${mm}`,
      dayName: days[date.getDay()],
    };
  }
}

const startAlarmCron = () => {
  cron.schedule("* * * * *", async () => {
    try {
      const now = new Date();
      const activeAlarms = await Alarm.find({ isActive: true }).lean();
      if (!activeAlarms.length) return;

      const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

      for (const alarm of activeAlarms) {
        const tz = alarm.timezone || "Asia/Kolkata";
        const { currentTime, dayName } = getTimeInZone(now, tz);

        if (alarm.time !== currentTime) continue;

        const dayIndex = DAY_NAMES.indexOf(dayName);

          // Weekdays check (Mon-Fri)
          if (alarm.repeat === "Weekdays" && (dayIndex === 0 || dayIndex === 6)) {
            continue;
          }

          // Custom days check
          if (alarm.repeat === "Custom") {
            const customDays = Array.isArray(alarm.customDays) ? alarm.customDays : [];
            const hasDay =
              customDays.includes(dayName) ||
              customDays.includes(dayIndex) ||
              customDays.includes(String(dayIndex));
            if (!hasDay) continue;
          }

          const user = await User.findById(alarm.userId).lean();
          if (!user?.fcmToken) continue;

          const emoji = alarm.purpose?.emoji || "⏰";
          const titleText = alarm.label || alarm.purpose?.label || "Smart Alarm";
          const bodyText = alarm.message || `${emoji} ${titleText} — Tap to open & dismiss`;

          await sendPush({
            token: user.fcmToken,
            title: `${emoji} ${titleText}`,
            body: bodyText,
            data: {
              type: "ALARM_RING",
              alarmId: alarm._id.toString(),
              clickUrl: "/dashboard/smart-alarm",
            },
          });
        }
      } catch (err) {
        console.error("❌ Alarm cron error:", err.message || err);
      }
    });
};

module.exports = startAlarmCron;
