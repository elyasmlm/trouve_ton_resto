import { Link } from 'react-router-dom'
import { LEGAL } from '../legal.js'

const UPDATED = '31 décembre 2026'
const Info = ({ name }) => LEGAL[name] || <span className="legal__todo">à compléter</span>

function Page({ title, children }) {
  return (
    <article className="wrap fade-in legal" style={{ maxWidth: 720 }}>
      <h1>{title}</h1>
      <p className="detail__muted">Mise à jour le {UPDATED}</p>
      {children}
    </article>
  )
}

export function MentionsLegales() {
  return (
    <Page title="Mentions légales">
      <h2>Éditeur du site</h2>
      <p>
        <Info name="editor" />
        <br />
        <Info name="address" />
        <br />
        Contact : <Info name="contact" />
      </p>
      <h2>Hébergeur</h2>
      <p>
        <Info name="host" />
      </p>
      <h2>Données et crédits</h2>
      <p>
        Cartes, recherche d’adresses et une partie des fiches : © les contributeurs d’OpenStreetMap (licence ODbL). Adresses complétées avec la Base Adresse Nationale (Licence Ouverte 2.0). Une partie des informations sur les restaurants provient d’Overture Maps. Les vérifications de SIRET
        utilisent l’API Recherche d’entreprises de l’État.
      </p>
    </Page>
  )
}

export function Confidentialite() {
  return (
    <Page title="Confidentialité">
      <p>
        Le responsable du traitement est <Info name="editor" /> (contact : <Info name="contact" />).
      </p>

      <h2>Ce que nous enregistrons, et pourquoi</h2>
      <ul>
        <li>
          <b>Ton compte</b> (pseudo, adresse mail, mot de passe chiffré, préférences) : pour te connecter et personnaliser le site. Base : le service que tu demandes.
        </li>
        <li>
          <b>Ce que tu publies</b> (avis, réponses, photos, listes, restos ajoutés, signalements) : pour faire fonctionner le site. Base : le service que tu demandes.
        </li>
        <li>
          <b>Ton journal et ton profil</b> (restos où tu as mangé, dates, notes, présentation, photo, membres suivis) : pour te les montrer et les partager selon tes choix. Base : le service
          que tu demandes. Les personnes avec qui tu manges ne sont visibles que de toi.
        </li>
        <li>
          <b>Ce qui affine ton fil</b> (restos montrés, ouverts ou écartés, cuisines et mots-clés cherchés) : pour te proposer des restos qui te ressemblent. Base : notre intérêt à
          te proposer un fil utile. Personne d’autre ne le voit. Tu peux le consulter, le corriger, le couper ou l’effacer dans <Link to="/compte/algorithme">Mon algorithme</Link>. Le
          fil ne déduit rien de ta religion ni de ta santé : les mots-clés comme « halal », « sans gluten » ou « accessible » ne sont pas retenus.
        </li>
        <li>
          <b>Restos suivis, questions et réponses</b> : pour te montrer leurs nouveautés, te prévenir si tu le demandes, et t’aider à avoir une réponse. Base : le service que tu
          demandes. Tes questions et réponses sont publiques ; un restaurateur voit combien de personnes suivent son resto, jamais qui.
        </li>
        <li>
          <b>Restos sponsorisés</b> : ceux que tu as vus ou ouverts sont retenus sept jours, pour ne pas te montrer le même plus de deux fois par semaine et compter les vues. Base : notre
          intérêt à financer le site sans te déranger. Sans compte, ton adresse IP sert à cette limite, en mémoire seulement. Tu peux masquer un resto sponsorisé pour de bon.
        </li>
        <li>
          <b>Tes groupes</b> (membres, votes, messages) : pour décider ensemble où manger. Base : le service que tu demandes. Seuls les membres du groupe les voient ; un message signalé
          est montré à notre équipe.
        </li>
        <li>
          <b>Pour les restaurateurs</b> (SIRET, raison sociale, adresse mail ou numéro qui reçoit un code) : pour vérifier qu’un resto est bien le tien. Base : notre intérêt à
          empêcher l’usurpation.
        </li>
        <li>
          <b>Adresse IP</b> : gardée en mémoire un court moment pour bloquer les abus. Base : la sécurité du site.
        </li>
        <li>
          <b>Fréquentation des fiches et tendances</b> : des totaux par jour (vues, ajouts à une liste, cuisines cherchées), sans rien sur les personnes. Les repas et les avis servent aussi à
          calculer les restos en vogue et à conseiller les membres qui ont des goûts proches, sans dire de qui ils viennent.
        </li>
      </ul>
      <p>Ta position n’est demandée que si tu cherches autour de toi. Elle est arrondie à environ 100 m, sert à la recherche et n’est pas enregistrée dans ton compte.</p>

      <h2>Qui voit quoi</h2>
      <p>
        Ton pseudo, ton profil, tes avis, tes photos, tes badges affichés et tes listes publiques sont visibles de tous. Ton journal n’est vu que de tes amis, sauf si tu choisis autre chose. Ton adresse mail n’est pas publique. Les administrateurs du site
        voient ce qui sert à la modération et aux vérifications. Tes données ne sont jamais vendues ni transmises aux restaurateurs sponsorisés.
      </p>

      <h2>Services extérieurs</h2>
      <ul>
        <li>OpenStreetMap : ton navigateur y charge les fonds de carte (ton adresse IP lui est donc transmise), et notre serveur y cherche les adresses.</li>
        <li>API Recherche d’entreprises : reçoit le SIRET à vérifier.</li>
        <li>Prestataires d’envoi de mails et de SMS : reçoivent l’adresse ou le numéro qui doit recevoir un code.</li>
        <li>Google Maps : seulement si tu cliques sur « Itinéraire ».</li>
      </ul>

      <h2>Stockage sur ton appareil</h2>
      <p>
        Pas de cookies publicitaires ni de mesure d’audience. Un seul cookie, nécessaire, garde ta session. Le stockage du navigateur retient seulement que tu es connecté, ton choix de
        continuer en invité, le fait que tu as activé la position, le filtre « Halal » ou « Végé » de ton fil et, sans compte, les restos sponsorisés que tu as masqués.
      </p>

      <h2>Durées</h2>
      <p>
        Ton compte et ce que tu publies sont gardés tant que ton compte existe. Les codes de réinitialisation sont effacés après un jour, les codes de vérification des
        restaurateurs après 30 jours. Ce qui affine ton fil est effacé après 180 jours sans nouveauté, sauf ce que tu as écarté toi-même.
      </p>

      <h2>Tes droits</h2>
      <p>
        Dans <Link to="/compte/supprimer">Mes données</Link>, tu peux télécharger tes données ou supprimer ton compte. Pour toute autre demande (correction, opposition,
        limitation), écris à <Info name="contact" />. Tu peux aussi saisir la CNIL sur cnil.fr.
      </p>
    </Page>
  )
}

export function Conditions() {
  return (
    <Page title="Conditions d’utilisation">
      <h2>Le service</h2>
      <p>Trouve Ton Resto aide à trouver un restaurant et à partager son avis. Les informations des fiches peuvent être incomplètes ou dépassées : vérifie avant de te déplacer.</p>
      <h2>Ton compte</h2>
      <p>Garde ton mot de passe pour toi. Tu peux supprimer ton compte à tout moment.</p>
      <h2>Ce que tu publies</h2>
      <ul>
        <li>Des avis sincères, sur des restaurants que tu as essayés.</li>
        <li>Pas d’insultes, de propos illégaux, de publicité ni d’informations privées sur quelqu’un.</li>
        <li>Seulement des photos que tu as le droit de partager. Tu nous autorises à les afficher sur le site tant qu’elles y sont.</li>
      </ul>
      <p>Un contenu signalé peut être retiré par un administrateur.</p>
      <h2>Restos sponsorisés</h2>
      <p>
        Un restaurateur peut payer pour mettre son resto en avant. Il est alors marqué « Sponsorisé », et n’apparaît que s’il correspond à ta recherche ou à tes goûts, près de toi. Payer ne change ni
        les notes, ni les avis, ni l’ordre des autres résultats. Les restos sont classés selon tes goûts, leur note, la distance et ce que tu cherches.
      </p>
      <h2>Restaurateurs</h2>
      <p>Ce que tu publies au nom de ton resto doit être vrai : prix, dates et régime (halal, végétarien, pescétarien) engagent ton établissement.</p>
      <p>Ne rattache à ton compte que des restaurants que tu exploites ou représentes. Une fausse demande peut entraîner la fermeture du compte.</p>
    </Page>
  )
}
