const TelegramBot = require("node-telegram-bot-api");
const { createClient } = require("@supabase/supabase-js");

const bot = new TelegramBot(process.env.BOT_TOKEN, { polling: true });

const db = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

const ADMIN = Number(process.env.ADMIN_ID);
const CHANNEL = "@TawoVPN";
const MINI_APP = "https://tawovpn.github.io/Tawovpn/";

const plans = [
  ["10 گیگ", 10, 150000],
  ["20 گیگ", 20, 300000],
  ["30 گیگ", 30, 450000],
  ["40 گیگ", 40, 600000],
  ["50 گیگ", 50, 750000],
  ["60 گیگ", 60, 900000],
  ["70 گیگ", 70, 950000],
  ["80 گیگ", 80, 1000000],
  ["90 گیگ", 90, 1150000],
  ["100 گیگ", 100, 1300000]
];

const menu = {
  reply_markup: {
    keyboard: [
      ["🛒 باز کردن فروشگاه", "🎁 تست رایگان"],
      ["💰 کیف پول", "🛍 خرید اشتراک"],
      ["📚 آموزش اتصال", "🎧 پشتیبانی"],
      ["👤 حساب کاربری", "🔄 تمدید سرویس"]
    ],
    resize_keyboard: true
  }
};

async function saveUser(msg) {
  const id = msg.from.id;

  const { error } = await db.from("users").upsert({
    telegram_id: id,
    first_name: msg.from.first_name || "",
    username: msg.from.username || ""
  }, { onConflict: "telegram_id" });

  if (error) console.error("Save user:", error.message);
}

async function isMember(id) {
  try {
    const member = await bot.getChatMember(CHANNEL, id);
    return ["member", "administrator", "creator"].includes(member.status);
  } catch {
    return false;
  }
}

async function showPlans(chatId) {
  const keyboard = plans.map((p, i) => [{
    text: `${p[0]} - ${p[2].toLocaleString("en-US")} تومان`,
    callback_data: `plan_${i}`
  }]);

  await bot.sendMessage(chatId, "📦 یکی از اشتراک‌ها را انتخاب کن:", {
    reply_markup: { inline_keyboard: keyboard }
  });
}

async function getSession(id) {
  const { data } = await db.from("bot_sessions")
    .select("*")
    .eq("telegram_id", id)
    .maybeSingle();

  return data || {};
}

async function setSession(id, state, data = {}) {
  await db.from("bot_sessions").upsert({
    telegram_id: id,
    state,
    data,
    updated_at: new Date().toISOString()
  }, { onConflict: "telegram_id" });
}

async function clearSession(id) {
  await setSession(id, null, {});
}

async function showAdmin(chatId) {
  if (chatId !== ADMIN) return;

  await bot.sendMessage(chatId, "پنل مدیریت TawoVPN", {
    reply_markup: {
      inline_keyboard: [
        [{ text: "💳 رسیدهای پرداخت", callback_data: "admin_receipts" }],
        [{ text: "🎁 درخواست‌های تست", callback_data: "admin_trials" }]
      ]
    }
  });
}

bot.onText(/\/start/, async (msg) => {
  const id = msg.from.id;
  await saveUser(msg);

  if (!(await isMember(id))) {
    return bot.sendMessage(id,
      "برای استفاده از ربات ابتدا عضو کانال شو:",
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: "عضویت در کانال", url: "https://t.me/TawoVPN" }],
            [{ text: "بررسی عضویت", callback_data: "check_member" }]
          ]
        }
      }
    );
  }

  bot.sendMessage(id, "به فروشگاه TawoVPN خوش آمدی 🌐", menu);
});

bot.on("callback_query", async (q) => {
  const id = q.from.id;
  const chatId = q.message.chat.id;
  const data = q.data;

  await bot.answerCallbackQuery(q.id);

  if (data === "check_member") {
    if (await isMember(id)) {
      return bot.sendMessage(id, "عضویتت تأیید شد ✅", menu);
    }
    return bot.sendMessage(id, "هنوز عضو کانال نشدی.");
  }

  if (data.startsWith("plan_")) {
    const index = Number(data.split("_")[1]);
    const plan = plans[index];

    if (!plan) return;

    await setSession(id, "payment_method", {
      plan_name: plan[0],
      volume_gb: plan[1],
      price: plan[2]
    });

    return bot.sendMessage(chatId, `اشتراک ${plan[0]} انتخاب شد.\nروش پرداخت را انتخاب کن:`, {
      reply_markup: {
        inline_keyboard: [
          [{ text: "💳 کارت‌به‌کارت", callback_data: "pay_card" }],
          [{ text: "💰 پرداخت از کیف پول", callback_data: "pay_wallet" }]
        ]
      }
    });
  }

  if (data === "pay_card") {
    const session = await getSession(id);
    const plan = session.data || {};

    if (!plan.plan_name) return;

    const { data: order, error } = await db.from("orders").insert({
      telegram_id: id,
      plan_name: plan.plan_name,
      volume_gb: plan.volume_gb,
      price: plan.price,
      duration_days: 30,
      payment_method: "card",
      status: "pending"
    }).select().single();

    if (error) {
      console.error(error);
      return bot.sendMessage(chatId, "ثبت سفارش ناموفق بود. دوباره تلاش کن.");
    }

    await setSession(id, "waiting_receipt", { order_id: order.id });

    return bot.sendMessage(chatId,
      `💳 اطلاعات پرداخت\n\nشماره کارت:\n${process.env.CARD_NUMBER}\n\nبه نام:\n${process.env.CARD_HOLDER}\n\nپس از پرداخت، تصویر رسید را همین‌جا ارسال کن.`
    );
  }

  if (data === "pay_wallet") {
    const session = await getSession(id);
    const plan = session.data || {};

    if (!plan.plan_name) return;

    const { data: orderId, error } = await db.rpc("purchase_with_wallet", {
      p_telegram_id: id,
      p_plan_name: plan.plan_name,
      p_volume_gb: plan.volume_gb,
      p_price: plan.price,
      p_request_id: crypto.randomUUID()
    });

    if (error) {
      return bot.sendMessage(chatId, "موجودی کیف پول کافی نیست یا خرید انجام نشد.");
    }

    await clearSession(id);
    return bot.sendMessage(chatId,
      `خرید ثبت شد ✅\nشماره سفارش: ${orderId}\nبرای دریافت کانفیگ منتظر بررسی ادمین باش.`
    );
  }

  if (data === "admin_receipts" && id === ADMIN) {
    const { data: receipts } = await db.from("payment_receipts")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(10);

    if (!receipts || receipts.length === 0) {
      return bot.sendMessage(chatId, "رسید پرداخت جدیدی وجود ندارد.");
    }

    for (const receipt of receipts) {
      await bot.sendPhoto(chatId, receipt.file_id, {
        caption: `رسید شماره ${receipt.id}\nسفارش: ${receipt.order_id}\nکاربر: ${receipt.telegram_id}`,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "✅ تأیید", callback_data: `approve_${receipt.id}` },
              { text: "❌ رد", callback_data: `reject_${receipt.id}` }
            ]
          ]
        }
      });
    }
    return;
  }

  if (data.startsWith("approve_") && id === ADMIN) {
    const receiptId = Number(data.split("_")[1]);

    const { data: result, error } = await db.rpc("approve_payment_receipt", {
      p_receipt_id: receiptId,
      p_admin_id: ADMIN
    });

    if (error || !result) {
      return bot.sendMessage(chatId, "این رسید قبلاً بررسی شده یا خطایی رخ داده.");
    }

    const { data: receipt } = await db.from("payment_receipts")
      .select("telegram_id,order_id")
      .eq("id", receiptId)
      .single();

    if (receipt) {
      await bot.sendMessage(receipt.telegram_id,
        `پرداختت تأیید شد ✅\nشماره سفارش: ${receipt.order_id}\nبرای دریافت کانفیگ منتظر بمان.`
      );
    }

    return bot.sendMessage(chatId, "رسید تأیید شد ✅");
  }

  if (data.startsWith("reject_") && id === ADMIN) {
    const receiptId = Number(data.split("_")[1]);

    const { data: receipt } = await db.from("payment_receipts")
      .select("*")
      .eq("id", receiptId)
      .eq("status", "pending")
      .single();

    if (!receipt) return bot.sendMessage(chatId, "رسید پیدا نشد یا قبلاً بررسی شده.");

    await db.from("payment_receipts")
      .update({ status: "rejected" })
      .eq("id", receiptId)
      .eq("status", "pending");

    await bot.sendMessage(receipt.telegram_id, "رسید پرداختت رد شد ❌");
    return bot.sendMessage(chatId, "رسید رد شد.");
  }

  if (data === "admin_trials" && id === ADMIN) {
    const { data: trials } = await db.from("trial_requests")
      .select("*")
      .eq("status", "pending")
      .limit(10);

    if (!trials || trials.length === 0) {
      return bot.sendMessage(chatId, "درخواست تست جدیدی وجود ندارد.");
    }

    for (const trial of trials) {
      await bot.sendMessage(chatId,
        `درخواست تست رایگان\nکاربر: ${trial.telegram_id}`
      );
    }
  }
});

bot.on("photo", async (msg) => {
  const id = msg.from.id;
  const session = await getSession(id);

  if (session.state !== "waiting_receipt") return;

  const orderId = session.data.order_id;
  const fileId = msg.photo[msg.photo.length - 1].file_id;

  const { error } = await db.from("payment_receipts").insert({
    order_id: orderId,
    telegram_id: id,
    file_id: fileId,
    status: "pending"
  });

  if (error) {
    console.error(error);
    return bot.sendMessage(id, "ثبت رسید ناموفق بود. دوباره تلاش کن.");
  }

  await clearSession(id);
  await bot.sendMessage(id, "رسید دریافت شد ✅ منتظر بررسی ادمین باش.");

  await bot.sendMessage(ADMIN, `رسید پرداخت جدید برای سفارش ${orderId} دریافت شد.`);
});

bot.on("message", async (msg) => {
  if (!msg.text || msg.text.startsWith("/")) return;

  const id = msg.from.id;
  const text = msg.text;

  if (text === "🛒 باز کردن فروشگاه") {
    return bot.sendMessage(id, "برای ورود به فروشگاه روی دکمه زیر بزن:", {
      reply_markup: {
        inline_keyboard: [
          [{ text: "🛒 ورود به فروشگاه", web_app: { url: MINI_APP } }]
        ]
      }
    });
  }

  if (text === "🛍 خرید اشتراک") {
    return showPlans(id);
  }

  if (text === "💰 کیف پول") {
    const { data: user } = await db.from("users")
      .select("wallet_balance")
      .eq("telegram_id", id)
      .single();

    return bot.sendMessage(id,
      `موجودی کیف پول: ${(user?.wallet_balance || 0).toLocaleString("en-US")} تومان`
    );
  }

  if (text === "👤 حساب کاربری") {
    const { data: user } = await db.from("users")
      .select("*")
      .eq("telegram_id", id)
      .single();

    return bot.sendMessage(id,
      `👤 حساب کاربری\n\nشناسه: ${id}\nنام: ${msg.from.first_name || "-"}\nنام کاربری: @${msg.from.username || "-"}\nموجودی: ${(user?.wallet_balance || 0).toLocaleString("en-US")} تومان`
    );
  }

  if (text === "🎁 تست رایگان") {
    const { data, error } = await db.rpc("request_free_trial", {
      p_telegram_id: id
    });

    if (error) {
      console.error(error);
      return bot.sendMessage(id, "ثبت درخواست ناموفق بود.");
    }

    return bot.sendMessage(id,
      data
        ? "درخواست تست رایگان ثبت شد 🎁 منتظر بررسی ادمین باش."
        : "قبلاً درخواست تست رایگان ثبت کرده‌ای."
    );
  }

  if (text === "🎧 پشتیبانی") {
    await setSession(id, "support", {});
    return bot.sendMessage(id, "پیامت را بنویس تا برای پشتیبانی ارسال کنم.");
  }

  if (text === "📚 آموزش اتصال") {
    return bot.sendMessage(id,
      "📱 آموزش و برنامه‌های اتصال:\n\n" +
      "اندروید: V2rayNG یا V2Box\n" +
      "آیفون: V2Box یا Streisand\n" +
      "ویندوز: V2rayN\n\n" +
      "برای راهنمایی بیشتر به پشتیبانی پیام بده: @twhanr"
    );
  }

  if (text === "🔄 تمدید سرویس") {
    return showPlans(id);
  }

  if (id === ADMIN && text === "/admin") {
    return showAdmin(id);
  }

  const session = await getSession(id);

  if (session.state === "support") {
    await bot.sendMessage(ADMIN,
      `پیام پشتیبانی جدید\nاز کاربر: ${id}\n\n${text}`
    );
    await clearSession(id);
    return bot.sendMessage(id, "پیامت برای پشتیبانی ارسال شد.");
  }
});

bot.on("polling_error", (error) => {
  console.error("Polling error:", error.message);
});

console.log("TawoVPN bot started.");
