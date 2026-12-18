// Конфиг чата в телефоне.
//
// Провайдер по умолчанию — OpenRouter: бесплатные модели и работает из РФ/РБ без VPN.
// Ключ: https://openrouter.ai/workspaces/default/keys (начинается с sk-or-v1-).
// Модель openrouter/free сама выбирает доступную бесплатную модель.
// Лимиты бесплатных моделей: 20 запросов/мин, 50/день (1000/день после покупки 10 кредитов).
// Список бесплатных моделей: https://openrouter.ai/models?max_price=0
//
// В публичной версии сайта ключ НЕ хранится в этом файле: запросы идут через
// proxyUrl — функцию Netlify (netlify/functions/chat.js в отдельном служебном
// проекте vitali-chat-proxy), где ключ лежит в секрете OPENROUTER_API_KEY.
// Если proxyUrl пустой, чат работает напрямую с openrouter.ai по apiKey
// (для локальной разработки; помните, что файл на GitHub Pages виден всем).
//
// Запасной вариант — Groq (https://console.groq.com/keys): baseUrl
// 'https://api.groq.com/openai/v1', model 'openai/gpt-oss-120b', но из РФ/РБ
// он доступен только через VPN.
window.CHAT_CONFIG = {
  provider: 'openrouter',
  baseUrl: 'https://openrouter.ai/api/v1',
  model: 'openrouter/free',
  apiKey: '', // пусто: ключ хранится на прокси, а не в статическом JS
  proxyUrl: 'https://vitali-chat-proxy.netlify.app/.netlify/functions/chat', // приоритетнее apiKey
}
