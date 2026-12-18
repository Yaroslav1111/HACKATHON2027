SSID = "YOUR_IOT_WIFI"
WIFI_PASSWORD = ""
BROKER = "192.168.1.10"
PORT = 1883
ROOM = "A101"
USER = "room-A101"
PASSWORD = ""

# Optional adapter with actual AC remote, light and meter telemetry.
USE_UART = False
UART_RX = 16
UART_TX = 17
UART_BAUD = 115200

# Optional dry-contact input. None means "not installed", not "closed".
WINDOW_PIN = None
# Optional second contact if the room has two independent windows.
WINDOW_PIN_2 = None
WINDOW_OPEN_LEVEL = 1
