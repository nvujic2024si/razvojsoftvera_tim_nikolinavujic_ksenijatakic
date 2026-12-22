package org.raflab.lms.controllers;

import jakarta.validation.Valid;
import lombok.AllArgsConstructor;
import org.raflab.lms.controllers.request.LoginRequest;
import org.raflab.lms.controllers.response.KorisnikResponse;
import org.raflab.lms.controllers.response.LoginResponse;
import org.raflab.lms.service.AuthService;
import org.raflab.lms.service.KorisnikService;
import org.raflab.lms.utils.Converters;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@AllArgsConstructor
@RequestMapping(path = "/api/auth")
public class AuthController {

    final AuthService authService;
    final KorisnikService korisnikService;

    @PostMapping(path = "/login")
    public LoginResponse login(@RequestBody @Valid LoginRequest request) {
        return Converters.toLoginResponse(authService.login(request.getEmail(), request.getLozinka()));
    }

    @GetMapping(path = "/me")
    public KorisnikResponse me(JwtAuthenticationToken auth) {
        return Converters.toKorisnikResponse(korisnikService.findByEmail(auth.getToken().getSubject()));
    }
}