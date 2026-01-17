interface TelegramWebApp {
  initData: string;
}

interface Window {
  Telegram?: {
    WebApp?: TelegramWebApp;
  };
  API_BASE_URL?: string;
}
