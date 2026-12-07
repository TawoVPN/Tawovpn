const TelegramBot = require('node-telegram-bot-api');

const TOKEN = process.env.BOT_TOKEN;
const CHANNEL = '@TawoVPN';

const bot = new TelegramBot(TOKEN, { polling: true });

bot.onText(/\/start/, async (msg) => {
    const chatId = msg.chat.id;

    bot.sendMessage(chatId,
        '👑 به فروشگاه TawoVPN خوش آمدید!\n\nبرای استفاده از ربات ابتدا عضو کانال ما شوید.',
        {
            reply_markup: {
                inline_keyboard: [
                    [
                        {
                            text: '📢 عضویت در کانال',
                            url: 'https://t.me/TawoVPN'
                        }
                    ],
                    [
                        {
                            text: '✅ بررسی عضویت',
                            callback_data: 'check_join'
                        }
                    ]
                ]
            }
        }
    );
});

bot.on('callback_query', async (query) => {
    if (query.data === 'check_join') {
        const userId = query.from.id;

        try {
            const member = await bot.getChatMember(CHANNEL, userId);

            if (['member', 'administrator', 'creator'].includes(member.status)) {
                await bot.answerCallbackQuery(query.id, {
                    text: 'عضویت شما تأیید شد!'
                });

                await bot.sendMessage(query.message.chat.id,
                    '🎉 عضویت شما تأیید شد!\n\nبه فروشگاه TawoVPN خوش آمدید.'
                );
            } else {
                await bot.answerCallbackQuery(query.id, {
                    text: '❌ هنوز عضو کانال نشده‌اید.',
                    show_alert: true
                });
            }
        } catch (error) {
            await bot.answerCallbackQuery(query.id, {
                text: 'خطا در بررسی عضویت. دوباره تلاش کنید.',
                show_alert: true
            });
        }
    }
});
