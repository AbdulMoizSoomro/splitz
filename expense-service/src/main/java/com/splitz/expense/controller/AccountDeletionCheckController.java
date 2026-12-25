package com.splitz.expense.controller;

import com.splitz.expense.dto.AccountDeletionCheckDTO;
import com.splitz.expense.service.AccountDeletionCheckService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
@Tag(name = "Account Deletion", description = "What stands in the way of deleting an account")
@SecurityRequirement(name = "bearerAuth")
public class AccountDeletionCheckController {

  private final AccountDeletionCheckService accountDeletionCheckService;

  @GetMapping("/users/{id}/deletion-check")
  @Operation(
      summary = "Check whether an account can be deleted",
      description =
          "Reports open balances, unconfirmed payments and owned groups. user-service asks this"
              + " before it deletes an account.")
  @PreAuthorize("@splitzAuthorizer.isSelfOrAdmin(#id)")
  public ResponseEntity<AccountDeletionCheckDTO> check(@PathVariable("id") Long id) {
    return ResponseEntity.ok(accountDeletionCheckService.check(id));
  }
}
