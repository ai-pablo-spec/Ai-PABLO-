PABLO - خطوات التركيب

أولًا: الريبو على GitHub
1) احذف الملفات القديمة من الريبو: README.txt و bot-server.js
   (افتح الملف، التلات نقط فوق، Delete file، ثم Commit changes).
2) اضغط Add file ثم Upload files وارفع التلاتة دول مع بعض:
   index.html
   bot.js
   config.js
   (لو في ملفات بنفس الاسم بتتبدل بالجديد.)
3) استنى دقيقة وافتح الموقع وحدّثه بـ Ctrl+Shift+R.
   سطر السؤال في آخر الصفحة شغال بالوضع البسيط: بيرد من بيانات الصفحة نفسها (PABLO إيه، المنتجات، التواصل، العنوان).

ثانيًا: الذكاء الاصطناعي (اختياري) على Cloudflare
ملف worker.js مش بيترفع على الريبو. بيتحط على Cloudflare بس.
1) في Cloudflare اعمل Worker جديد والصق فيه محتوى worker.js.
2) من Settings ثم Variables and Secrets ضيف:
   ANTHROPIC_API_KEY  (كـ Secret)
   ALLOW_ORIGIN       https://ai-pablo-spec.github.io
3) انسخ عنوان الـ Worker. على GitHub افتح config.js (أيقونة القلم)، وحط العنوان بين علامتي التنصيص مكان endpoint، ثم Commit changes.
4) حط حد صرف شهري على المفتاح من لوحة Anthropic، لأن أي حد يعرف عنوان الـ Worker يقدر يبعتله أسئلة.

لو الـ Worker وقف أو فشل، البوت بيرجع للوضع البسيط لوحده.

تعديل المحتوى
عدّل بيانات PABLO (المنتجات، التواصل، العنوان) في index.html. البوت بيقرا المحتوى من الصفحة نفسها، فأي بيانات تضيفها بيرد بيها.
