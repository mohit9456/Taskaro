function getAllowedOrigins() {
  return [
    process.env.CLIENT_URL,
    process.env.NEXTAUTH_URL,
    ...(process.env.ALLOWED_ORIGINS
      ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim())
      : []),
  ].filter(Boolean);
}

function corsOriginValidator(origin, callback) {
  const allowedOrigins = getAllowedOrigins();
  if (!origin || allowedOrigins.includes(origin) || origin.endsWith(".vercel.app")) {
    return callback(null, true);
  }
  return callback(new Error("Not allowed by CORS"));
}

module.exports = { getAllowedOrigins, corsOriginValidator };
