const TelegramBot = require("node-telegram-bot-api");

const TOKEN = process.env.BOT_TOKEN;

if (!TOKEN) {
  throw new Error("BOT_TOKEN is missing!");
}

const bot = new TelegramBot(TOKEN, {
  polling: true
});

const menu = {
  reply_markup: {
    keyboard: [
      ["🛒 باز کردن فروشگاه", "🎁 تست رایگان"],
      ["💰 کیف پول", "🛍 خرید اشتراک"],
      ["📚 آموزش اتصال", "🎧 پشتیبانی"],
      ["👤 حساب کاربری", "🔄 تمدید سرویس"]
    ],
    resize_keyboard: true,
    is_persistent: true
  }
};

bot.onText(/\/start/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    "به ربات TawoVPN خوش آمدی 🌐\nاز منوی پایین استفاده کن.",
    menu
  );
});

bot.on("message", (msg) => {
  if (!msg.text || msg.text.startsWith("/")) return;

  const id = msg.chat.id;
  const text = msg.text;

  const responses = {
    "🛒 باز کردن فروشگاه": "فروشگاه TawoVPN به‌زودی آماده می‌شود.",
    "🎁 تست رایگان": "بخش تست رایگان در حال آماده‌سازی است.",
    "💰 کیف پول": "بخش کیف پول در حال آماده‌سازی است.",
    "🛍 خرید اشتراک": "بخش خرید اشتراک در حال آماده‌سازی است.",
    "📚 آموزش اتصال": "برای آموزش اتصال، به پشتیبانی پیام بده: @twhanr",
    "🎧 پشتیبانی": "پشتیبانی: @twhanr",
    "👤 حساب کاربری": "حساب کاربری TawoVPN",
    "🔄 تمدید سرویس": "بخش تمدید سرویس در حال آماده‌سازی است."
  };

  if (responses[text]) {
    bot.sendMessage(id, responses[text], menu);
  }
});

bot.on("polling_error", (error) => {
  console.log("Polling error:", error.message);
});

console.log("TawoVPN bot started!");
