# Privacy Policy / Gizlilik Politikası

**Last updated / Son güncelleme:** 2026-11-30

## English

Auto Refresh Plus for Firefox does not collect, transmit, sell, or share any data.

- The extension makes **no network requests** and contains no analytics, telemetry, ads, or remote code.
- The extension stores your last used refresh configuration (`mode`, `interval`, `min`, `max`, `bypassCache`) and the auto-start rules you create (page address pattern, interval, enabled state). This data stays in Firefox local extension storage on your device.
- Active refresh timers are kept in memory only and are discarded when the tab closes or Firefox restarts.
- The `tabs` permission is used to read the current tab's title and URL (for the popup header and rule matching) and to reload tabs. Browsing history is never stored or transmitted; only the address patterns you explicitly save as rules are stored locally.
- The `menus` permission is used only to build the right-click menu on the extension's toolbar icon.
- No page content is read and no content scripts are injected.

The add-on manifest declares `data_collection_permissions.required = ["none"]`.

Questions: open an issue at <https://github.com/cengizkemec/auto-refresh-plus-firefox/issues>.

## Türkçe

Auto Refresh Plus for Firefox hiçbir veriyi toplamaz, iletmez, satmaz veya paylaşmaz.

- Eklenti **hiçbir ağ isteği** göndermez; analitik, telemetri, reklam veya uzaktan kod içermez.
- Eklenti, en son kullanılan yenileme ayarını (`mode`, `interval`, `min`, `max`, `bypassCache`) ve oluşturduğunuz otomatik başlatma kurallarını (sayfa adresi deseni, aralık, etkinlik durumu) saklar. Bu veriler cihazınızdaki Firefox yerel eklenti depolamasında kalır.
- Etkin yenileme zamanlayıcıları yalnızca bellekte tutulur; sekme kapanınca veya Firefox yeniden başlayınca silinir.
- `tabs` izni, açık sekmenin başlığını ve URL'sini (popup başlığı ve kural eşleştirme için) okumak ve sekmeleri yenilemek için kullanılır. Tarama geçmişi asla saklanmaz veya iletilmez; yalnızca kural olarak açıkça kaydettiğiniz adres desenleri yerel olarak saklanır.
- `menus` izni yalnızca eklentinin araç çubuğu simgesine sağ tık menüsü eklemek için kullanılır.
- Hiçbir sayfa içeriği okunmaz ve hiçbir content script enjekte edilmez.

Eklenti manifesti `data_collection_permissions.required = ["none"]` bildirir.

Sorularınız için: <https://github.com/cengizkemec/auto-refresh-plus-firefox/issues>.
