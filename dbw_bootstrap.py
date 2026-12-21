"""Scoped, additive DBW bootstrap. Existing objects are never overwritten."""
import discord
import logging
import asyncio
log = logging.getLogger("donnerfaust_manager")
ROLES = [["Prospect","8795A8"],["Associate","A3B5D0"],["Brother / Sister","8CACE0"],["Thunderborn","6B9EEA"],["Veteran","5788DE"],["Lieutenant","4075DB"],["Captain","3265D1"],["Commander","2554C7"],["Overseer","BA9633"],["Counselor","D4AF37"],["Underboss","E5C158"],["Don","FFD700"],["Barrel Works","0A2458"],["The Covenant","D4AF37"],["Kunde","95A5A6"],["DBW Leitung","0A2458"],["DBW Leadership","0A2458"],["DBW Council","0A2458"],["DBW Don Access","0A2458"]]
PLAN = [["🏛️・EINGANGSBEREICH","public","👋・willkommen 📜・hausordnung 📢・ankündigungen ℹ️・wichtige-informationen 🍷・getränkesortiment 💰・preisliste 📬・briefkasten",""],["🤝・KUNDENBEREICH","customer","📢・kundeninformationen 💬・kundenchat 🛒・bestellungen 🚚・lieferinformationen 🏷️・angebote-und-aktionen 🤝・geschäftspartnerschaften ⭐・kundenfeedback","Kundenlounge|Kundengespräch"],["🍷・MITARBEITERBEREICH","Barrel Works","📢・mitarbeiterinformationen 📖・betriebshandbuch 💬・mitarbeiterchat 📅・dienstplanung 📋・arbeitsaufträge 🍇・weinproduktion 🍺・bierproduktion 🥃・spirituosenproduktion 🥤・getränkeproduktion 📦・lagerbestand 🚚・auslieferungen 📝・arbeitsberichte 📚・schulungen 🏖️・abmeldungen","Aufenthaltsraum|Produktion|Auslieferung"],["💼・GESCHÄFTSLEITUNG","DBW Leitung","📢・leitungsinformationen 💬・leitungschat 📅・unternehmensplanung 📋・aufgabenverteilung 👥・personalverwaltung 📂・personalakten 📨・bewerbungsverwaltung 💰・buchhaltung 📊・umsatzübersicht 📈・geschäftsentwicklung 🤝・kundenverträge 🏷️・preisgestaltung 📑・geschäftsdokumente 📝・besprechungsprotokolle 🗄️・archiv","Geschäftsleitung|Personalgespräch|Konferenzraum"],["⚡・STORMBORN","The Covenant","📢・ankündigungen 📜・ehrenkodex 📖・handbuch 🏅・rangordnung ℹ️・mitgliederinformationen 💬・mitgliederchat 📅・wochenplanung 📋・aufgabenverteilung 📝・berichte 📦・bestandsverwaltung 📚・mitgliederschulungen ⚡・traditionen 🏆・ehrenhalle 🏖️・abmeldungen","Donnerhalle|Aufenthaltsraum|Besprechungsraum"],["⚔️・LEADERSHIP","DBW Leadership","📢・führungsinformationen 💬・führungschat 📅・organisationsplanung 📋・aufgabenverwaltung 👥・mitgliederverwaltung 📂・mitgliederakten 📨・bewerbungen 🏅・beförderungen ⚠️・disziplinarverwaltung 📚・schulungsverwaltung 📝・besprechungsprotokolle 🗄️・führungsarchiv","Führungsbüro|Besprechungsraum|Personalgespräch"],["🛡️・HIGH COUNCIL","DBW Council","📢・ratsinformationen 💬・ratschat 📅・strategische-planung ⚖️・ratsbeschlüsse 🗳️・abstimmungen 👥・interne-angelegenheiten 💰・finanzverwaltung 📊・organisationsübersicht 📑・organisationsdokumente 📝・ratsprotokolle 🗄️・ratsarchiv","Ratskammer"],["👑・THE DON","DBW Don Access","👑・büro-des-don 💬・direktionschat 📋・direktionsplanung 📜・direktionsbeschlüsse 💰・finanzübersicht 📝・persönliche-notizen 🔒・vertrauliche-dokumente 🗄️・direktionsarchiv","Privatbüro|Direktionsbesprechung"]]
_lock = asyncio.Lock()
_done = False

async def build(bot):
    global _done
    if not bot.user or bot.user.id != 1583050359201595474:
        return
    async with _lock:
        if _done:
            return
        guild = bot.get_guild(1584351660543574120)
        if guild is None:
            log.error("DBW setup: target guild missing")
            return
        me = guild.me
        if not me or not (me.guild_permissions.manage_roles and me.guild_permissions.manage_channels):
            log.error("DBW setup: missing manage roles/channels")
            return
        roles = {}
        created = 0
        try:
            for name, color in ROLES:
                role = discord.utils.get(guild.roles, name=name)
                if role is None:
                    role = await guild.create_role(name=name, colour=discord.Colour(int(color, 16)), permissions=discord.Permissions.none(), reason="Approved DBW bootstrap")
                    created += 1
                roles[name] = role
            for name, access, texts, voices in PLAN:
                category = discord.utils.get(guild.categories, name=name)
                if category is not None:
                    log.warning("DBW setup: existing category left unchanged: %s", name)
                    continue
                overwrites = {guild.default_role: discord.PermissionOverwrite(view_channel=access == "public"), me: discord.PermissionOverwrite(view_channel=True, manage_channels=True)}
                if access == "customer":
                    for key in ("Kunde", "Barrel Works"):
                        overwrites[roles[key]] = discord.PermissionOverwrite(view_channel=True)
                elif access != "public":
                    overwrites[roles[access]] = discord.PermissionOverwrite(view_channel=True)
                category = await guild.create_category(name, overwrites=overwrites, reason="Approved DBW bootstrap")
                created += 1
                for channel in texts.split():
                    await guild.create_text_channel(channel, category=category, reason="Approved DBW bootstrap")
                    created += 1
                for channel in filter(None, voices.split("|")):
                    await guild.create_voice_channel(channel, category=category, reason="Approved DBW bootstrap")
                    created += 1
            _done = True
            log.info("DBW setup complete: %d objects created; existing categories preserved", created)
        except Exception:
            log.exception("DBW setup stopped after %d objects; review partial category before retry", created)
