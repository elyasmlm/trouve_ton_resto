// Sélectionne explicitement la base
db = db.getSiblingDB('trouve_ton_resto');

// Idempotent : crée la collection, ou met à jour son validateur si elle existe déjà.
// Ce script tourne au premier démarrage de Mongo, mais peut aussi être relancé à la main
// pour appliquer une évolution du schéma (voir README).
function ensureCollection(name, jsonSchema) {
  const validator = { $jsonSchema: jsonSchema };
  const exists = db.getCollectionNames().includes(name);
  if (exists) {
    db.runCommand({ collMod: name, validator: validator, validationLevel: "strict" });
  } else {
    db.createCollection(name, { validator: validator });
  }
}

const NUM = ["int", "double", "decimal"];
const SOCIAL = {
  bsonType: "object",
  properties: {
    facebook: { bsonType: "string" },
    instagram: { bsonType: "string" },
    twitter: { bsonType: "string" },
    tiktok: { bsonType: "string" },
    youtube: { bsonType: "string" },
    google_maps: { bsonType: "string" },
    tripadvisor: { bsonType: "string" }
  }
};
const HHMM = "^([01][0-9]|2[0-3]):[0-5][0-9]$";
const DAY_SLOTS = {
  bsonType: "array",
  items: {
    bsonType: "object",
    required: ["open", "close"],
    properties: {
      open: { bsonType: "string", pattern: HHMM },
      close: { bsonType: "string", pattern: HHMM }
    }
  }
};
const MEAL_TYPES = ["breakfast", "brunch", "lunch", "dinner", "snack", "late_night"];
const ROLES = ["user", "premium", "restaurateur", "admin"];

//CUISINES
ensureCollection("cuisines", {
  bsonType: "object",
  required: ["cuisine_name"],
  properties: {
    cuisine_name: { bsonType: "string" },
    description: { bsonType: "string" }
  }
});
db.cuisines.createIndex({ cuisine_name: 1 }, { unique: true });

//REVIEWS
ensureCollection("reviews", {
  bsonType: "object",
  required: ["rating", "resto", "user", "date"],
  properties: {
    rating: { bsonType: NUM },
    comment: { bsonType: "string" },
    // notes par critère, facultatives
    scores: {
      bsonType: "object",
      properties: {
        food: { bsonType: NUM },
        service: { bsonType: NUM },
        place: { bsonType: NUM },
        price: { bsonType: NUM },
        ingredients: { bsonType: NUM }
      }
    },
    helpful: { bsonType: NUM },
    helpful_by: { bsonType: "array", items: { bsonType: "objectId" } },
    resto: { bsonType: "objectId" },
    user: { bsonType: "objectId" },
    date: { bsonType: "date" },
    // réponse publique du restaurateur (une seule par avis)
    reply: {
      bsonType: "object",
      properties: {
        text: { bsonType: "string", maxLength: 1000 },
        user: { bsonType: "objectId" },
        date: { bsonType: "date" }
      }
    }
  }
});
db.reviews.createIndex({ resto: 1, user: 1 }, { unique: true });
db.reviews.createIndex({ resto: 1, date: -1 });

//RATINGS : source de vérité des notes, une ligne par (resto, source)
ensureCollection("ratings", {
  bsonType: "object",
  required: ["value", "source", "resto", "date"],
  properties: {
    value: { bsonType: NUM },
    source: { bsonType: "string" }, // google, tripadvisor, inside, etc.
    date: { bsonType: "date" },
    resto: { bsonType: "objectId" },
    total_reviews: { bsonType: "int" }
  }
});
db.ratings.createIndex({ resto: 1, source: 1 }, { unique: true });

//OPEN HOURS : un document par resto, référencé par restos.open_hours
// weekly.<jour> = liste de créneaux [{ open: "12:00", close: "14:30" }] ([] = fermé ce jour-là)
ensureCollection("open_hours", {
  bsonType: "object",
  required: ["resto", "timezone", "weekly"],
  properties: {
    resto: { bsonType: "objectId" },
    timezone: { bsonType: "string" },
    weekly: {
      bsonType: "object",
      properties: {
        mon: DAY_SLOTS,
        tue: DAY_SLOTS,
        wed: DAY_SLOTS,
        thu: DAY_SLOTS,
        fri: DAY_SLOTS,
        sat: DAY_SLOTS,
        sun: DAY_SLOTS
      }
    },
    exceptions: {
      bsonType: "object",
      properties: {
        from: { bsonType: "string" }, // YYYY-MM-DD
        to: { bsonType: "string" }
      }
    },
    temporaryClosures: {
      bsonType: "object",
      properties: {
        from: { bsonType: "string" },
        to: { bsonType: "string" },
        reason: { bsonType: "string" }
      }
    }
  }
});
db.open_hours.createIndex({ resto: 1 }, { unique: true });

//RESTOS
ensureCollection("restos", {
  bsonType: "object",
  required: ["name", "location", "add_date", "created_at", "updated_at"],
  properties: {
    name: { bsonType: "string" },
    location: {
      bsonType: "object",
      required: ["street", "city", "state", "zip"],
      properties: {
        street: { bsonType: "string" },
        city: { bsonType: "string" },
        state: { bsonType: "string" },
        zip: { bsonType: "string" },
        country: { bsonType: "string" } // code ISO 3166-1 alpha-2 (FR, BE, ...)
      }
    },
    // Point GeoJSON [longitude, latitude] pour la carte et la recherche par proximité.
    // Optionnel : un resto ajouté à la main peut être géocodé plus tard.
    geo: {
      bsonType: "object",
      required: ["type", "coordinates"],
      properties: {
        type: { enum: ["Point"] },
        coordinates: {
          bsonType: "array",
          minItems: 2,
          maxItems: 2,
          items: { bsonType: ["double", "int"] }
        }
      }
    },
    cuisines: { bsonType: "array", items: { bsonType: "objectId" } },
    meal_types: { bsonType: "array", items: { enum: MEAL_TYPES } },
    price_range: { bsonType: "string" },
    add_date: { bsonType: "date" },
    // Résumé dénormalisé, recalculé à partir de la collection ratings
    rating: {
      bsonType: "object",
      properties: {
        google_rating: { bsonType: NUM },
        tripadvisor_rating: { bsonType: NUM },
        inside_rating: { bsonType: NUM }
      }
    },
    status: { bsonType: "string" }, // ouvert/fermé/etc.
    verified: { bsonType: "bool" }, // validé par un admin
    open_hours: { bsonType: "objectId" },
    halal_certificate: { bsonType: "bool" },
    vegan: { bsonType: "bool" },
    added_by: { bsonType: "objectId" }, // user
    created_at: { bsonType: "date" },
    updated_at: { bsonType: "date" },
    social_networks: SOCIAL,
    phone_numbers: { bsonType: "array", items: { bsonType: "string" } },
    website: { bsonType: "string" },
    description: { bsonType: "string", maxLength: 1000 },
    siret: { bsonType: "string" }, // 14 chiffres, posé quand un admin valide le rattachement d'un restaurateur
    tags: { bsonType: "array", items: { bsonType: "string" } }
  }
});
db.restos.createIndex({ "location.city": 1 });
db.restos.createIndex({ tags: 1 });
db.restos.createIndex({ siret: 1 }, { unique: true, partialFilterExpression: { siret: { $type: "string" } } });
db.restos.createIndex({ name: "text", tags: "text" });
db.restos.createIndex({ geo: "2dsphere" });
db.restos.createIndex({ cuisines: 1 });
db.restos.createIndex({ verified: 1 });

//PHOTOS
ensureCollection("photos", {
  bsonType: "object",
  required: ["resto", "user", "url", "created_at"],
  properties: {
    resto: { bsonType: "objectId" },
    user: { bsonType: "objectId" },
    url: { bsonType: "string" },
    caption: { bsonType: "string" },
    created_at: { bsonType: "date" }
  }
});
db.photos.createIndex({ resto: 1, created_at: -1 });

//LISTS : wishlist, eatenlist et listes personnalisées (éventuellement collaboratives)
ensureCollection("lists", {
  bsonType: "object",
  required: ["user", "name", "type", "created_at", "updated_at"],
  properties: {
    user: { bsonType: "objectId" }, // propriétaire
    name: { bsonType: "string" },
    type: { enum: ["wishlist", "eatenlist", "custom"] },
    restos: { bsonType: "array", items: { bsonType: "objectId" } },
    collaborators: { bsonType: "array", items: { bsonType: "objectId" } },
    is_public: { bsonType: "bool" },
    created_at: { bsonType: "date" },
    updated_at: { bsonType: "date" }
  }
});
db.lists.createIndex({ user: 1, name: 1 }, { unique: true });
db.lists.createIndex({ collaborators: 1 });
db.lists.createIndex({ restos: 1 });

//NOTIFICATIONS
ensureCollection("notifications", {
  bsonType: "object",
  required: ["user", "type", "message", "read", "created_at"],
  properties: {
    user: { bsonType: "objectId" },
    type: { bsonType: "string" }, // new_badge, review_reply, list_invite, ...
    message: { bsonType: "string" },
    read: { bsonType: "bool" },
    data: { bsonType: "object" }, // ex. { resto: ObjectId(...) }
    created_at: { bsonType: "date" }
  }
});
db.notifications.createIndex({ user: 1, read: 1, created_at: -1 });

//CLAIMS : demandes de rattachement d'un restaurateur à un resto existant (validées par un admin)
ensureCollection("claims", {
  bsonType: "object",
  required: ["user", "resto", "siret", "company_name", "status", "created_at"],
  properties: {
    user: { bsonType: "objectId" },
    resto: { bsonType: "objectId" },
    siret: { bsonType: "string" },
    company_name: { bsonType: "string" },
    checks: { bsonType: "object" }, // comparaison avec la base Sirene faite à l'envoi de la demande
    status: { enum: ["pending", "approved", "rejected"] },
    rejection_reason: { bsonType: "string" },
    resolved_by: { bsonType: "objectId" },
    resolved_at: { bsonType: "date" },
    created_at: { bsonType: "date" }
  }
});
db.claims.createIndex({ user: 1, resto: 1 }, { unique: true });
db.claims.createIndex({ status: 1, created_at: 1 });

//CHALLENGES : codes de vérification envoyés à un contact (e-mail ou téléphone) d'un restaurant, supprimés au bout de 30 jours
ensureCollection("challenges", {
  bsonType: "object",
  required: ["purpose", "ref", "resto", "channel", "target", "source", "code_hash", "expires_at", "status", "created_at"],
  properties: {
    purpose: { enum: ["claim", "dispute"] },
    ref: { bsonType: "objectId" },
    resto: { bsonType: "objectId" },
    channel: { enum: ["email", "sms"] },
    target: { bsonType: "string" },
    source: { enum: ["known", "typed", "admin"] },
    code_hash: { bsonType: "string" },
    expires_at: { bsonType: "date" },
    attempts: { bsonType: NUM },
    status: { enum: ["pending", "verified", "failed"] },
    created_at: { bsonType: "date" }
  }
});
db.challenges.createIndex({ purpose: 1, ref: 1, created_at: -1 });
db.challenges.createIndex({ target: 1, created_at: -1 });
db.challenges.createIndex({ created_by: 1, created_at: -1 });
db.challenges.createIndex({ created_at: 1 }, { expireAfterSeconds: 2592000 });

//PASSWORD_RESETS : code de réinitialisation du mot de passe (un par compte), supprimé au bout d'un jour
ensureCollection("password_resets", {
  bsonType: "object",
  required: ["user"],
  properties: {
    user: { bsonType: "objectId" },
    code_hash: { bsonType: "string" },
    expires_at: { bsonType: "date" },
    attempts: { bsonType: NUM },
    sent_at: { bsonType: "array", items: { bsonType: "date" } }
  }
});
db.password_resets.createIndex({ user: 1 }, { unique: true });
db.password_resets.createIndex({ updated_at: 1 }, { expireAfterSeconds: 86400 });

//MAIL_CODES : code de confirmation d'une adresse mail (un par compte), supprimé au bout d'un jour
ensureCollection("mail_codes", {
  bsonType: "object",
  required: ["user"],
  properties: {
    user: { bsonType: "objectId" },
    mail: { bsonType: "string" },
    code_hash: { bsonType: "string" },
    expires_at: { bsonType: "date" },
    attempts: { bsonType: NUM },
    sent_at: { bsonType: "array", items: { bsonType: "date" } }
  }
});
db.mail_codes.createIndex({ user: 1 }, { unique: true });
db.mail_codes.createIndex({ updated_at: 1 }, { expireAfterSeconds: 86400 });

//VISITS : journal des repas d'un membre
ensureCollection("visits", {
  bsonType: "object",
  required: ["user", "resto", "day"],
  properties: {
    user: { bsonType: "objectId" },
    resto: { bsonType: "objectId" },
    day: { bsonType: "string" },
    rating: { bsonType: NUM },
    note: { bsonType: "string" },
    with: { bsonType: "array", items: { bsonType: "string" } },
    again: { bsonType: "bool" }
  }
});
db.visits.createIndex({ user: 1, day: -1, _id: -1 });
db.visits.createIndex({ resto: 1 });

//FOLLOWS : un membre en suit un autre
ensureCollection("follows", {
  bsonType: "object",
  required: ["follower", "member"],
  properties: {
    follower: { bsonType: "objectId" },
    member: { bsonType: "objectId" }
  }
});
db.follows.createIndex({ follower: 1, member: 1 }, { unique: true });
db.follows.createIndex({ member: 1 });

//RESTO_FOLLOWS, POSTS, QUESTIONS : abonnements aux restos, publications des restaurateurs, onglet « Questions »
ensureCollection("resto_follows", {
  bsonType: "object",
  required: ["user", "resto", "notify"],
  properties: {
    user: { bsonType: "objectId" },
    resto: { bsonType: "objectId" },
    notify: { bsonType: "bool" }
  }
});
db.resto_follows.createIndex({ user: 1, resto: 1 }, { unique: true });
db.resto_follows.createIndex({ resto: 1, notify: 1 });

ensureCollection("posts", {
  bsonType: "object",
  required: ["resto", "user", "type", "text", "created_at"],
  properties: {
    resto: { bsonType: "objectId" },
    user: { bsonType: "objectId" },
    type: { enum: ["news", "dish", "offer", "event"] },
    text: { bsonType: "string" },
    day: { bsonType: "string" },
    likes: { bsonType: NUM },
    created_at: { bsonType: "date" }
  }
});
db.posts.createIndex({ resto: 1, created_at: -1 });
db.posts.createIndex({ created_at: -1 });
db.posts.createIndex({ liked_by: 1 });

ensureCollection("questions", {
  bsonType: "object",
  required: ["resto", "user", "text", "answers", "created_at"],
  properties: {
    resto: { bsonType: "objectId" },
    user: { bsonType: "objectId" },
    text: { bsonType: "string" },
    by_resto: { bsonType: "bool" },
    answers: { bsonType: "array" },
    created_at: { bsonType: "date" }
  }
});
db.questions.createIndex({ resto: 1, created_at: -1 });
db.questions.createIndex({ user: 1, created_at: -1 });
db.questions.createIndex({ "answers._id": 1 });
db.questions.createIndex({ "answers.user": 1 });

//GROUPS, OUTINGS, MESSAGES : groupes de graille (membres, sorties à décider, discussion)
ensureCollection("groups", {
  bsonType: "object",
  required: ["name", "owner", "members", "invite_code"],
  properties: {
    name: { bsonType: "string" },
    owner: { bsonType: "objectId" },
    members: { bsonType: "array", items: { bsonType: "object", required: ["user"], properties: { user: { bsonType: "objectId" }, joined_at: { bsonType: "date" }, read_at: { bsonType: "date" } } } },
    invite_code: { bsonType: "string" }
  }
});
db.groups.createIndex({ "members.user": 1 });
db.groups.createIndex({ invite_code: 1 }, { unique: true });
ensureCollection("outings", {
  bsonType: "object",
  required: ["group", "by", "status", "choices"],
  properties: {
    group: { bsonType: "objectId" },
    by: { bsonType: "objectId" },
    title: { bsonType: "string" },
    when: { bsonType: "date" },
    status: { enum: ["open", "decided"] },
    choices: { bsonType: "array" },
    winner: { bsonType: "objectId" }
  }
});
db.outings.createIndex({ group: 1, status: 1, created_at: -1 });
ensureCollection("messages", {
  bsonType: "object",
  required: ["group", "text", "created_at"],
  properties: {
    group: { bsonType: "objectId" },
    user: { bsonType: "objectId" },
    text: { bsonType: "string", maxLength: 1000 },
    created_at: { bsonType: "date" }
  }
});
db.messages.createIndex({ group: 1, _id: -1 });
db.messages.createIndex({ user: 1 });

//SUGGESTIONS : corrections de fiches proposées par les membres, validées par le restaurateur ou la modération
ensureCollection("suggestions", {
  bsonType: "object",
  required: ["resto", "user", "changes", "status", "created_at"],
  properties: {
    resto: { bsonType: "objectId" },
    user: { bsonType: "objectId" },
    changes: { bsonType: "object" },
    note: { bsonType: "string" },
    diet: { bsonType: "bool" },
    status: { enum: ["pending", "accepted", "rejected"] },
    created_at: { bsonType: "date" }
  }
});
db.suggestions.createIndex({ user: 1, resto: 1 }, { unique: true, partialFilterExpression: { status: "pending" } });
db.suggestions.createIndex({ status: 1, created_at: 1 });
db.suggestions.createIndex({ resto: 1, status: 1 });

//RESTO_STATS : fréquentation d'une fiche, des totaux par jour
ensureCollection("resto_stats", {
  bsonType: "object",
  required: ["resto", "day"],
  properties: {
    resto: { bsonType: "objectId" },
    day: { bsonType: "string" },
    views: { bsonType: NUM },
    phone: { bsonType: NUM },
    website: { bsonType: NUM },
    directions: { bsonType: NUM },
    saves: { bsonType: NUM }
  }
});
db.resto_stats.createIndex({ resto: 1, day: 1 }, { unique: true });
db.resto_stats.createIndex({ day: 1 });

//SIGNALS : ce que le fil retient d'un membre (compteurs par resto, cuisine ou mot-clé), effacé après 180 jours sans nouveauté
ensureCollection("signals", {
  bsonType: "object",
  required: ["user", "kind", "ref", "at"],
  properties: {
    user: { bsonType: "objectId" },
    kind: { enum: ["resto", "cuisine", "tag", "hidden", "muted_cuisine", "muted_tag", "hidden_ad"] },
    ref: { bsonType: ["objectId", "string"] },
    at: { bsonType: "date" },
    expires_at: { bsonType: "date" }
  }
});
db.signals.createIndex({ user: 1, kind: 1, ref: 1 }, { unique: true });
db.signals.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });

//CAMPAIGNS, AD_VIEWS : mises en avant payées par les restaurateurs, et vues utiles (gardées sept jours)
ensureCollection("campaigns", {
  bsonType: "object",
  required: ["resto", "user", "views", "used", "status", "created_at"],
  properties: {
    resto: { bsonType: "objectId" },
    user: { bsonType: "objectId" },
    views: { bsonType: NUM },
    used: { bsonType: NUM },
    opens: { bsonType: NUM },
    status: { enum: ["pending", "active", "paused", "ended", "rejected"] },
    created_at: { bsonType: "date" }
  }
});
db.campaigns.createIndex({ status: 1, created_at: 1 });
db.campaigns.createIndex({ user: 1 });
db.campaigns.createIndex({ resto: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["pending", "active", "paused"] } } });

ensureCollection("ad_views", {
  bsonType: "object",
  required: ["campaign", "resto", "at"],
  properties: {
    campaign: { bsonType: "objectId" },
    resto: { bsonType: "objectId" },
    user: { bsonType: "objectId" },
    at: { bsonType: "date" }
  }
});
db.ad_views.createIndex({ user: 1, resto: 1, at: 1 });
db.ad_views.createIndex({ at: 1 }, { expireAfterSeconds: 604800 });

//SEARCH_STATS : cuisines et mots-clés cherchés, des totaux par jour sans rien sur les personnes
ensureCollection("search_stats", {
  bsonType: "object",
  required: ["day", "kind", "ref"],
  properties: {
    day: { bsonType: "string" },
    kind: { enum: ["cuisine", "tag"] },
    ref: { bsonType: ["objectId", "string"] },
    count: { bsonType: NUM },
    expires_at: { bsonType: "date" }
  }
});
db.search_stats.createIndex({ day: 1, kind: 1, ref: 1 }, { unique: true });
db.search_stats.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });

//DISPUTES : un restaurateur conteste le rattachement d'un resto à un autre compte (usurpation), départagé par un admin
ensureCollection("disputes", {
  bsonType: "object",
  required: ["resto", "challenger", "siret", "company_name", "message", "status", "created_at"],
  properties: {
    resto: { bsonType: "objectId" },
    challenger: { bsonType: "objectId" },
    against: { bsonType: "array", items: { bsonType: "objectId" } },
    siret: { bsonType: "string" },
    company_name: { bsonType: "string" },
    message: { bsonType: "string", maxLength: 1000 },
    status: { enum: ["open", "verifying", "verified", "resolved"] },
    outcome: { enum: ["transfer", "keep"] },
    created_at: { bsonType: "date" }
  }
});
db.disputes.createIndex({ status: 1, created_at: 1 });
db.disputes.createIndex({ challenger: 1, resto: 1 });
db.disputes.createIndex({ against: 1 });

//BADGES : définitions des succès à débloquer (le déblocage est stocké dans users.badges)
ensureCollection("badges", {
  bsonType: "object",
  required: ["code", "name"],
  properties: {
    code: { bsonType: "string" },
    name: { bsonType: "string" },
    description: { bsonType: "string" },
    icon: { bsonType: "string" }
  }
});
db.badges.createIndex({ code: 1 }, { unique: true });

//SUBSCRIPTIONS
ensureCollection("subscriptions", {
  bsonType: "object",
  required: ["name", "price_per_month", "price_per_year"],
  properties: {
    name: { bsonType: "string" },
    avantages: { bsonType: "array", items: { bsonType: "string" } },
    price_per_month: { bsonType: NUM },
    price_per_year: { bsonType: NUM }
  }
});
db.subscriptions.createIndex({ name: 1 }, { unique: true });

//RANKS
ensureCollection("ranks", {
  bsonType: "object",
  required: ["name", "level"],
  properties: {
    name: { bsonType: "string" },
    level: { bsonType: "int" },
    icon: { bsonType: "string" },
    reward: { bsonType: "string" }
  }
});
db.ranks.createIndex({ name: 1 }, { unique: true });

//USERS
ensureCollection("users", {
  bsonType: "object",
  required: ["username", "mail", "password", "created_at", "updated_at"],
  properties: {
    username: { bsonType: "string" },
    mail: { bsonType: "string" },
    phone_number: { bsonType: "string" },
    address: {
      bsonType: "object",
      properties: {
        street: { bsonType: "string" },
        city: { bsonType: "string" },
        state: { bsonType: "string" },
        zip: { bsonType: "string" }
      }
    },
    password: { bsonType: "string" },
    role: { enum: ROLES }, // absent = "user"
    preferences: {
      bsonType: "object",
      properties: {
        cuisines: { bsonType: "array", items: { bsonType: "objectId" } },
        price_ranges: { bsonType: "array", items: { bsonType: "string" } },
        tags: { bsonType: "array", items: { bsonType: "string" } }
      }
    },
    subscription: { bsonType: "objectId" },
    rank: { bsonType: "objectId" },
    restos: { bsonType: "array", items: { bsonType: "objectId" } }, // restos possédés (restaurateur)
    badges: {
      bsonType: "array",
      items: {
        bsonType: "object",
        required: ["badge", "unlocked_at"],
        properties: {
          badge: { bsonType: "objectId" },
          unlocked_at: { bsonType: "date" }
        }
      }
    },
    exp_points: { bsonType: "int" },
    level: { bsonType: "int" },
    social_networks: SOCIAL,
    created_at: { bsonType: "date" },
    updated_at: { bsonType: "date" }
  }
});
db.users.createIndex({ username: 1 }, { unique: true });
db.users.createIndex({ username: 1 }, { name: "username_ci", unique: true, collation: { locale: "fr", strength: 2 } }); // « Lea » et « lea » : le même pseudo
db.users.createIndex({ mail: 1 }, { unique: true });

print("✅ Init OK: toutes les collections créées/mises à jour avec schémas et index.");
