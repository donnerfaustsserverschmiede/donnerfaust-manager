"""Scoped DBW reconciliation; preserve welcome and reuse matching channels."""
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
        try:
            original = await guild.fetch_channels()
            if any(isinstance(c, discord.TextChannel) and c.name == "📬・briefkasten" and c.topic == "DBW rebuild completed v1" for c in original):
                _done = True
                return
            welcomes = [c for c in original if isinstance(c, discord.TextChannel) and "willkommen" in c.name.casefold()]
            if len(welcomes) > 1:
                # Discord snowflakes order creation time; the original predates our bootstrap.
                welcomes.sort(key=lambda c: c.id)
                if all(c.name == "👋・willkommen" and c.category and c.category.name == PLAN[0][0] for c in welcomes[1:]):
                    welcomes = welcomes[:1]
            if len(welcomes) != 1:
                log.error("DBW setup stopped: expected exactly one welcome channel, found %d", len(welcomes))
                return
            welcome = welcomes[0]
            roles = {}
            keep = {welcome.id}
            for name, color in ROLES:
                role = discord.utils.get(guild.roles, name=name)
                if role is None:
                    role = await guild.create_role(name=name, colour=discord.Colour(int(color, 16)), permissions=discord.Permissions.none(), reason="Approved DBW rebuild")
                roles[name] = role
            for name, access, texts, voices in PLAN:
                overwrites = {guild.default_role: discord.PermissionOverwrite(view_channel=access == "public"), me: discord.PermissionOverwrite(view_channel=True, manage_channels=True)}
                if access == "customer":
                    for key in ("Kunde", "Barrel Works"):
                        overwrites[roles[key]] = discord.PermissionOverwrite(view_channel=True)
                elif access != "public":
                    overwrites[roles[access]] = discord.PermissionOverwrite(view_channel=True)
                category = discord.utils.get(guild.categories, name=name)
                if category is None:
                    category = await guild.create_category(name, overwrites=overwrites, reason="Approved DBW rebuild")
                else:
                    await category.edit(overwrites=overwrites, reason="Approved DBW rebuild")
                keep.add(category.id)
                for channel in texts.split():
                    if "willkommen" in channel:
                        obj = welcome
                        await obj.edit(category=category, sync_permissions=False, reason="Preserve welcome ID and permissions")
                    else:
                        obj = discord.utils.get(category.text_channels, name=channel)
                        if obj is None:
                            obj = await guild.create_text_channel(channel, category=category, reason="Approved DBW rebuild")
                        else:
                            await obj.edit(sync_permissions=True, reason="Approved DBW rebuild")
                    keep.add(obj.id)
                for channel in filter(None, voices.split("|")):
                    obj = discord.utils.get(category.voice_channels, name=channel)
                    if obj is None:
                        obj = await guild.create_voice_channel(channel, category=category, reason="Approved DBW rebuild")
                    else:
                        await obj.edit(sync_permissions=True, reason="Approved DBW rebuild")
                    keep.add(obj.id)
            marker = discord.utils.get(guild.text_channels, name="📬・briefkasten")
            if marker is None:
                log.error("DBW cleanup skipped: marker channel missing")
                return
            if marker.topic == "DBW rebuild completed v1":
                _done = True
                return
            # Only remove the snapshot of old objects after successful creation.
            # Do not repeat cleanup on later startups: the source is disabled after verification.
            for obj in sorted(original, key=lambda c: isinstance(c, discord.CategoryChannel)):
                if obj.id not in keep:
                    await obj.delete(reason="Owner approved DBW rebuild")
            await marker.edit(topic="DBW rebuild completed v1")
            _done = True
            log.info("DBW setup complete: %d retained objects; welcome ID %s preserved", len(keep), welcome.id)
        except Exception:
            log.exception("DBW setup stopped; inspect partial results")
