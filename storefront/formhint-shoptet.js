/**
 * formhint for Shoptet: address suggestions and field checks on a Shoptet shop's address forms.
 *
 * This file is the add-on's shared code: every shop that installs the add-on gets the same file, served from
 * Shoptet's CDN. What belongs to one shop comes from window.formhintShoptet, which the add-on's server writes
 * into that shop's page header through the Shoptet API (template include) whenever the shop saves its settings:
 *
 *   window.formhintShoptet = {
 *     key: "pk_…",                      // the shop's formhint API key, bound to the shop's domains
 *     api: "https://api.formhint.com",   // where the formhint API answers
 *     warnings: true,                    // notes when street, house number, postcode and city don't fit
 *     checks: { email: true, disposable: false, phone: true, names: true }
 *   };
 *
 * Without a key it does nothing. On a page with an address form (checkout step 2, registration, the customer's
 * settings) it loads the formhint widget, formhint-widget.js from the same folder, and attaches it to the
 * form's fields. The widget suggests streets as the customer types, fills the postcode and city of a pick,
 * and shows a note under a field that looks wrong. It never changes what the customer typed (except the
 * email fix the customer clicks) and never stops the order from being sent.
 *
 * Shoptet renders the same field ids in all its templates:
 *   billing:   #billStreet, #billHouseNumber (where the shop asks for it), #billZip, #billCity,
 *              #billRegionId (a list of regions in some countries), #billFullName, #billCompany
 *   delivery:  the same with "delivery" (#deliveryStreet, …), shown with "another shipping address"
 *   contact:   #email, #phone and its country code list, select[name=phoneCode]
 *   country:   #billCountryId and #deliveryCountryId are lists of Shoptet's numeric country ids whose
 *              options carry the ISO code in data-code; in checkout step 2 the country chosen in step 1
 *              is a hidden #billCountryIdInput, and the list's data-default-option.
 */
( function () {
	'use strict';

	var settings = window.formhintShoptet;
	if ( ! settings || typeof settings.key !== 'string' || settings.key === '' ) {
		return;
	}

	var DEFAULT_API = 'https://api.formhint.com';
	var SCAN_DELAY_MS = 100;
	var COUNTRY_CODE = /^[a-z]{2}$/i;
	var checks = settings.checks || {};

	// The notes, in the shop's language (<html lang>). {email} becomes the address most likely meant, as a
	// button that puts it in. Missing languages fall back to English.
	var MESSAGES = {
		cs: {
			city: 'Tuto obec jsme nenašli.',
			street: 'Tuto ulici jsme v této obci nenašli.',
			number: 'Toto číslo domu na této ulici neznáme.',
			zip: 'PSČ neodpovídá adrese.',
			email: 'Zkontrolujte prosím e-mailovou adresu.',
			emailTypo: 'Neměli jste na mysli {email}?',
			emailDisposable: 'Vypadá to na dočasnou e-mailovou adresu. Informace o objednávce na ni nemusí dorazit.',
			phone: 'Zkontrolujte prosím telefonní číslo.',
			name: 'Zkontrolujte prosím jméno.',
			company: 'Zkontrolujte prosím název firmy.',
		},
		sk: {
			city: 'Túto obec sme nenašli.',
			street: 'Túto ulicu sme v tejto obci nenašli.',
			number: 'Toto číslo domu na tejto ulici nepoznáme.',
			zip: 'PSČ nezodpovedá adrese.',
			email: 'Skontrolujte, prosím, e-mailovú adresu.',
			emailTypo: 'Nemysleli ste {email}?',
			emailDisposable: 'Vyzerá to na dočasnú e-mailovú adresu. Informácie o objednávke na ňu nemusia prísť.',
			phone: 'Skontrolujte, prosím, telefónne číslo.',
			name: 'Skontrolujte, prosím, meno.',
			company: 'Skontrolujte, prosím, názov firmy.',
		},
		hu: {
			city: 'Ezt a települést nem találtuk.',
			street: 'Ezt az utcát nem találtuk ezen a településen.',
			number: 'Ezt a házszámot nem ismerjük ebben az utcában.',
			zip: 'Az irányítószám nem illik a címhez.',
			email: 'Kérjük, ellenőrizze az e-mail-címet.',
			emailTypo: 'Erre gondolt: {email}?',
			emailDisposable: 'Ez egy ideiglenes e-mail-címnek tűnik. A rendeléssel kapcsolatos értesítések nem biztos, hogy megérkeznek.',
			phone: 'Kérjük, ellenőrizze a telefonszámot.',
			name: 'Kérjük, ellenőrizze a nevet.',
			company: 'Kérjük, ellenőrizze a cégnevet.',
		},
		de: {
			city: 'Diesen Ort haben wir nicht gefunden.',
			street: 'Diese Straße haben wir in diesem Ort nicht gefunden.',
			number: 'Diese Hausnummer kennen wir in dieser Straße nicht.',
			zip: 'Die Postleitzahl passt nicht zur Adresse.',
			email: 'Bitte prüfen Sie die E-Mail-Adresse.',
			emailTypo: 'Meinten Sie {email}?',
			emailDisposable: 'Das sieht nach einer Wegwerf-Adresse aus. Nachrichten zur Bestellung kommen dort womöglich nicht an.',
			phone: 'Bitte prüfen Sie die Telefonnummer.',
			name: 'Bitte prüfen Sie den Namen.',
			company: 'Bitte prüfen Sie den Firmennamen.',
		},
		pl: {
			city: 'Nie znaleźliśmy tej miejscowości.',
			street: 'Nie znaleźliśmy tej ulicy w tej miejscowości.',
			number: 'Nie znamy tego numeru domu na tej ulicy.',
			zip: 'Kod pocztowy nie pasuje do adresu.',
			email: 'Sprawdź adres e-mail.',
			emailTypo: 'Czy chodziło o {email}?',
			emailDisposable: 'To wygląda na tymczasowy adres e-mail. Informacje o zamówieniu mogą do niego nie dotrzeć.',
			phone: 'Sprawdź numer telefonu.',
			name: 'Sprawdź imię i nazwisko.',
			company: 'Sprawdź nazwę firmy.',
		},
		ro: {
			city: 'Nu am găsit această localitate.',
			street: 'Nu am găsit această stradă în această localitate.',
			number: 'Nu cunoaștem acest număr pe această stradă.',
			zip: 'Codul poștal nu se potrivește cu adresa.',
			email: 'Verificați adresa de e-mail.',
			emailTypo: 'Ați vrut să scrieți {email}?',
			emailDisposable: 'Pare o adresă de e-mail temporară. Este posibil ca informațiile despre comandă să nu ajungă la ea.',
			phone: 'Verificați numărul de telefon.',
			name: 'Verificați numele.',
			company: 'Verificați numele firmei.',
		},
		en: {
			city: 'We couldn’t find this city.',
			street: 'We couldn’t find this street in this city.',
			number: 'We don’t know this house number on this street.',
			zip: 'This postcode doesn’t match the address.',
			email: 'Check this email address.',
			emailTypo: 'Did you mean {email}?',
			emailDisposable: 'This looks like a throwaway email address. Order updates may not reach you.',
			phone: 'Check this phone number.',
			name: 'Check this name.',
			company: 'Check the company name.',
		},
	};

	// The address forms of a Shoptet page. Each is a set of selectors; a field the page doesn't have is skipped.
	var FORMS = [
		{
			id: 'billing',
			street: '#billStreet',
			number: '#billHouseNumber',
			zip: '#billZip',
			city: '#billCity',
			state: 'select#billRegionId',
			name: '#billFullName',
			company: '#billCompany',
			country: billingCountry,
		},
		{
			id: 'delivery',
			street: '#deliveryStreet',
			number: '#deliveryHouseNumber',
			zip: '#deliveryZip',
			city: '#deliveryCity',
			state: 'select#deliveryRegionId',
			name: '#deliveryFullName',
			company: '#deliveryCompany',
			country: deliveryCountry,
		},
		{
			// The phone number is checked against the country of its code list, not the address's.
			id: 'contact',
			email: '#email',
			phone: '#phone',
			country: phoneCountry,
		},
	];
	var ADDRESS_FIELDS = [ 'street', 'number', 'zip', 'city' ];
	var CHECKED_FIELDS = [ 'name', 'company', 'email', 'phone' ];

	// The attached forms by id: { attachment, elements, country }.
	var attached = {};
	var timer = null;

	function messages() {
		var lang = ( document.documentElement.getAttribute( 'lang' ) || '' ).slice( 0, 2 ).toLowerCase();
		var texts = Object.assign( {}, MESSAGES[ lang ] || MESSAGES.en );
		if ( settings.warnings === false ) {
			texts.city = texts.street = texts.number = texts.zip = '';
		}
		if ( ! checks.disposable ) {
			texts.emailDisposable = '';
		}
		return texts;
	}

	// The ISO code of one of Shoptet's numeric country ids, from the country lists or the phone code list.
	function countryCode( id ) {
		if ( ! id ) {
			return '';
		}
		var options = document.querySelectorAll( '#billCountryId option, #deliveryCountryId option' );
		for ( var i = 0; i < options.length; i++ ) {
			if ( options[ i ].value === id && COUNTRY_CODE.test( options[ i ].getAttribute( 'data-code' ) || '' ) ) {
				return options[ i ].getAttribute( 'data-code' ).toLowerCase();
			}
		}
		var phones = document.querySelectorAll( 'select[name=phoneCode] option' );
		for ( var j = 0; j < phones.length; j++ ) {
			var phone = parsePhoneOption( phones[ j ].value );
			if ( phone && String( phone.countryId ) === id ) {
				return phone.countryCode.toLowerCase();
			}
		}
		return '';
	}

	function parsePhoneOption( value ) {
		try {
			var phone = JSON.parse( value );
			return phone && COUNTRY_CODE.test( phone.countryCode || '' ) ? phone : null;
		} catch ( error ) {
			return null;
		}
	}

	// The shop's own country: the country list's default option.
	function defaultCountry() {
		var option = document.querySelector( '#billCountryId option[data-default-option], #deliveryCountryId option[data-default-option]' );
		var code = option ? option.getAttribute( 'data-code' ) || '' : '';
		return COUNTRY_CODE.test( code ) ? code.toLowerCase() : '';
	}

	// Where the delivery address lies: its own list where the page has one (registration, settings), else the
	// country chosen in checkout step 1, which Shoptet marks as the billing list's default.
	function deliveryCountry() {
		var list = document.getElementById( 'deliveryCountryId' );
		return ( list && countryCode( list.value ) ) || defaultCountry();
	}

	// The billing country: the list while the customer may change it (another shipping address, registration),
	// else the hidden field with the country of step 1.
	function billingCountry() {
		var list = document.getElementById( 'billCountryId' );
		if ( list && ! list.disabled && list.value ) {
			return countryCode( list.value ) || deliveryCountry();
		}
		var hidden = document.getElementById( 'billCountryIdInput' );
		if ( hidden && ! hidden.disabled && hidden.value ) {
			return countryCode( hidden.value ) || deliveryCountry();
		}
		return deliveryCountry();
	}

	function phoneCountry() {
		var list = document.querySelector( 'select[name=phoneCode]' );
		var phone = list ? parsePhoneOption( list.value ) : null;
		return phone ? phone.countryCode.toLowerCase() : billingCountry();
	}

	function find( selector ) {
		return selector ? document.querySelector( selector ) : null;
	}

	// The form's fields on the page now, with the checks the shop turned off left out.
	function elementsOf( form ) {
		var elements = {};
		var names = ADDRESS_FIELDS.concat( CHECKED_FIELDS );
		for ( var i = 0; i < names.length; i++ ) {
			var name = names[ i ];
			if ( ( name === 'name' || name === 'company' ) && checks.names === false ) {
				continue;
			}
			if ( ( name === 'email' && checks.email === false ) || ( name === 'phone' && checks.phone === false ) ) {
				continue;
			}
			var element = find( form[ name ] );
			if ( element && element.tagName === 'INPUT' ) {
				elements[ name ] = element;
			}
		}
		return elements;
	}

	function sameElements( a, b ) {
		var keys = Object.keys( a );
		if ( keys.length !== Object.keys( b ).length ) {
			return false;
		}
		for ( var i = 0; i < keys.length; i++ ) {
			if ( a[ keys[ i ] ] !== b[ keys[ i ] ] ) {
				return false;
			}
		}
		return true;
	}

	function detach( id ) {
		try {
			attached[ id ].attachment.destroy();
		} catch ( error ) {
			// Already gone with its fields.
		}
		delete attached[ id ];
	}

	function attach( form, elements ) {
		var country = form.country();
		var options = {
			key: settings.key,
			api: settings.api || DEFAULT_API,
			country: country,
			messages: messages(),
		};
		Object.keys( elements ).forEach( function ( name ) {
			options[ name ] = elements[ name ];
		} );
		if ( elements.street && form.state ) {
			// A selector, not an element: Shoptet swaps the region list when the country changes.
			options.state = form.state;
		}
		try {
			attached[ form.id ] = {
				attachment: window.FormHint.attach( options ),
				elements: elements,
				country: country,
			};
		} catch ( error ) {
			window.console.warn( 'formhint: could not attach to the ' + form.id + ' form', error );
		}
	}

	function scan() {
		timer = null;
		for ( var i = 0; i < FORMS.length; i++ ) {
			var form = FORMS[ i ];
			var elements = elementsOf( form );
			var entry = attached[ form.id ];
			if ( entry && ! sameElements( entry.elements, elements ) ) {
				detach( form.id );
				entry = null;
			}
			if ( ! Object.keys( elements ).length ) {
				continue;
			}
			if ( ! entry ) {
				attach( form, elements );
				continue;
			}
			var country = form.country();
			if ( country && country !== entry.country ) {
				entry.country = country;
				entry.attachment.setCountry( country );
			}
		}
	}

	function scheduleScan() {
		if ( timer === null ) {
			timer = window.setTimeout( scan, SCAN_DELAY_MS );
		}
	}

	function start() {
		scan();
		new window.MutationObserver( scheduleScan ).observe( document.body, { childList: true, subtree: true } );
		document.addEventListener( 'change', scheduleScan, true );
		// Shoptet's scripts change the country lists through jQuery, which no native listener hears.
		if ( window.jQuery ) {
			window.jQuery( 'html' ).on( 'change', 'select', scheduleScan );
		}
	}

	// Only pages with an address form load the widget.
	function hasAddressForm() {
		return !! document.querySelector( '#billStreet, #deliveryStreet' );
	}

	// This file's own address, while it runs: the widget lies beside it on the CDN. Read through Document's own
	// getter, and only a <script>: an element that the page names currentScript (<img name="currentScript"
	// src=…>, HTML a review or a note brings without any script) shadows document.currentScript, and the widget
	// would be loaded and run from its address.
	var thisScript = ( function () {
		var property = Object.getOwnPropertyDescriptor( Document.prototype, 'currentScript' );
		var running = property && property.get ? property.get.call( document ) : null;
		return running instanceof HTMLScriptElement ? running : null;
	}() );

	function loadWidget( done ) {
		if ( window.FormHint && typeof window.FormHint.attach === 'function' ) {
			done();
			return;
		}
		if ( ! thisScript || ! thisScript.src ) {
			return;
		}
		var widget = document.createElement( 'script' );
		widget.src = new URL( 'formhint-widget.js', thisScript.src ).href;
		widget.async = true;
		widget.onload = done;
		document.head.appendChild( widget );
	}

	function boot() {
		if ( hasAddressForm() ) {
			loadWidget( start );
		}
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', boot, { once: true } );
	} else {
		boot();
	}
}() );
