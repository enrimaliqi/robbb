import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import { createServer } from "http";
import { Server } from "socket.io";
import { SerialPort } from 'serialport';
import { ReadlineParser } from '@serialport/parser-readline';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });
  const PORT = 3000;

  app.use(express.json());

  // Mock user data storage
  let users: any[] = [];
  let sensorData = [
    { timestamp: Date.now() - 3600000 * 5, temp: 22.5, humidity: 45, soil: 32, co2: 410, gas: 0.12 },
    { timestamp: Date.now() - 3600000 * 4, temp: 23.1, humidity: 44, soil: 31, co2: 415, gas: 0.11 },
    { timestamp: Date.now() - 3600000 * 3, temp: 24.2, humidity: 42, soil: 30, co2: 420, gas: 0.13 },
    { timestamp: Date.now() - 3600000 * 2, temp: 23.8, humidity: 43, soil: 29, co2: 418, gas: 0.12 },
    { timestamp: Date.now() - 3600000 * 1, temp: 22.9, humidity: 46, soil: 28, co2: 412, gas: 0.14 },
  ];

  let lastArduinoUpdate = 0;
  const ARDUINO_TIMEOUT = 10000; // 10 seconds

  // Serial Port Setup for local USB connection
  const setupSerial = async () => {
    try {
      const ports = await SerialPort.list();
      const arduinoPort = ports.find(p => 
        p.manufacturer?.toLowerCase().includes('arduino') || 
        p.path.toLowerCase().includes('usb') || 
        p.path.toLowerCase().includes('acm')
      );
      
      if (arduinoPort) {
        console.log(`Found Arduino on ${arduinoPort.path}`);
        const port = new SerialPort({ path: arduinoPort.path, baudRate: 115200 });
        const parser = port.pipe(new ReadlineParser({ delimiter: '\r\n' }));
        
        parser.on('data', (data) => {
          try {
            const parsed = JSON.parse(data);
            const newData = {
              ...parsed,
              timestamp: Date.now(),
              source: 'arduino-usb'
            };
            sensorData.push(newData);
            if (sensorData.length > 100) sensorData.shift();
            io.emit("sensorData", newData);
            lastArduinoUpdate = Date.now();
          } catch (e) {
            // Silently ignore non-JSON data
          }
        });

        port.on('error', (err) => {
          console.error('SerialPort Error:', err.message);
        });
      }
    } catch (err: any) {
      if (err.code === 'ENOENT' && err.path === 'udevadm') {
        console.log("Serial port listing skipped: udevadm not found (likely running in a cloud environment without physical USB access).");
      } else {
        console.error("Serial setup error:", err);
      }
    }
  };
  setupSerial();

  // Mock data generator
  setInterval(() => {
    const now = Date.now();
    // Only generate mock data if Arduino hasn't sent data recently
    if (now - lastArduinoUpdate > ARDUINO_TIMEOUT) {
      const last = sensorData[sensorData.length - 1];
      const newData = {
        timestamp: now,
        temp: last.temp + (Math.random() - 0.5) * 0.5,
        humidity: Math.max(0, Math.min(100, last.humidity + (Math.random() - 0.5) * 1)),
        soil: Math.max(0, Math.min(100, last.soil + (Math.random() - 0.5) * 0.5)),
        co2: Math.max(300, last.co2 + (Math.random() - 0.5) * 10),
        gas: Math.max(0, last.gas + (Math.random() - 0.5) * 0.01),
      };
      sensorData.push(newData);
      if (sensorData.length > 100) sensorData.shift();
      io.emit("sensorData", newData);
    }
  }, 5000);

  // Auth Routes
  app.post("/api/auth/register", (req, res) => {
    const { email, password, name } = req.body;
    if (users.find(u => u.email === email)) {
      return res.status(400).json({ error: "User already exists" });
    }
    const newUser = { 
      id: Date.now().toString(), 
      email, 
      password, 
      name, 
      verified: false,
      notifications: {
        email: true,
        push: true,
        sms: false
      }
    };
    users.push(newUser);
    res.status(201).json(newUser);
  });

  app.post("/api/auth/login", (req, res) => {
    const { email, password } = req.body;
    const user = users.find(u => u.email === email && u.password === password);
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    res.json(user);
  });

  app.post("/api/auth/verify", (req, res) => {
    const { email } = req.body;
    const user = users.find(u => u.email === email);
    if (user) {
      user.verified = true;
      res.json({ success: true, user });
    } else {
      res.status(404).json({ error: "User not found" });
    }
  });

  app.post("/api/auth/update-profile", (req, res) => {
    const { email, name, notifications } = req.body;
    const user = users.find(u => u.email === email);
    if (user) {
      user.name = name;
      user.notifications = notifications;
      res.json({ success: true, user });
    } else {
      res.status(404).json({ error: "User not found" });
    }
  });

  app.post("/api/auth/update-password", (req, res) => {
    const { email, oldPassword, newPassword } = req.body;
    const user = users.find(u => u.email === email && u.password === oldPassword);
    if (user) {
      user.password = newPassword;
      res.json({ success: true });
    } else {
      res.status(401).json({ error: "Invalid old password" });
    }
  });

  // API Routes
  app.get("/api/sensors", (req, res) => {
    res.json({
      data: sensorData,
      lastUpdate: lastArduinoUpdate,
      isOnline: Date.now() - lastArduinoUpdate < ARDUINO_TIMEOUT
    });
  });

  app.post("/api/sensors", (req, res) => {
    lastArduinoUpdate = Date.now();
    const newData = {
      temp: Number(req.body.temp) || 0,
      humidity: Number(req.body.humidity) || 0,
      soil: Number(req.body.soil) || 0,
      co2: Number(req.body.co2) || 0,
      gas: Number(req.body.gas) || 0,
      timestamp: Date.now(),
      source: 'arduino'
    };
    sensorData.push(newData);
    if (sensorData.length > 100) sensorData.shift();
    io.emit("sensorData", newData);
    res.status(201).json({ success: true, received: newData });
  });

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
