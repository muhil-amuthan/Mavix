import { Server } from "socket.io";

let ioInstance = null;

export function initSocketServer(httpServer, { allowedOrigins = [] } = {}) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin) || origin.endsWith(".vercel.app")) {
          return callback(null, true);
        }
        return callback(new Error("Not allowed by CORS"));
      },
      credentials: true,
    },
  });

  ioInstance.on("connection", (socket) => {
    socket.on("disconnect", () => {});
  });

  return ioInstance;
}

export function getSocketIo() {
  return ioInstance;
}

export function broadcastNewTweet(serializedTweet) {
  if (ioInstance && serializedTweet) {
    ioInstance.emit("tweet:new", serializedTweet);
  }
}
