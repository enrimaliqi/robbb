/*
  Artemis Arduino Integration Sketch
  This sketch sends sensor data to the Artemis server via HTTP POST.
  Requires: ESP8266, ESP32, or Arduino with WiFi/Ethernet shield.
*/

#include <WiFi.h> // Use <ESP8266WiFi.h> for ESP8266
#include <HTTPClient.h>

// Replace with your network credentials
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// Replace with your Artemis App URL
const char* serverName = "https://ais-dev-tw4bnhnciyd2cddggrwch4-747173479473.europe-west2.run.app/api/sensors";

void setup() {
  Serial.begin(115200);
  WiFi.begin(ssid, password);
  Serial.println("Connecting to WiFi");
  while(WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("");
  Serial.print("Connected to WiFi network with IP Address: ");
  Serial.println(WiFi.localIP());
}

void loop() {
  // Read actual sensor values here
  float temp = 24.5 + (random(-50, 50) / 100.0);
  float humidity = 45.2 + (random(-100, 100) / 100.0);
  float soil = 35.0 + (random(-200, 200) / 100.0);
  int co2 = 420 + random(-10, 10);
  float gas = 0.15 + (random(-5, 5) / 100.0);

  // Create JSON string
  String json = "{\"temp\":" + String(temp) + 
                ",\"humidity\":" + String(humidity) + 
                ",\"soil\":" + String(soil) + 
                ",\"co2\":" + String(co2) + 
                ",\"gas\":" + String(gas) + "}";

  // Output to Serial for USB connection
  Serial.println(json);

  // Also send via WiFi if connected
  if(WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin(serverName);
    http.addHeader("Content-Type", "application/json");
    int httpResponseCode = http.POST(json);
    http.end();
  }
  
  // Send data every 5 seconds
  delay(5000);
}
